'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/panelUpload';
import { UPLOAD_DONE_EVENT, useUploads } from '@/lib/upload-context';
import { PickedFile, fromDrop, fromInput } from '@/lib/folderFiles';
import PanelFilePreview, { FileThumb, PanelFile } from '@/components/PanelFilePreview';
import UserProfileModal from '@/components/UserProfileModal';
import { PANEL_REQUESTS_EVENT } from '@/components/AdminNotifier';

type DriveStatus = { configured: boolean; connected: boolean; email: string | null };
type Req = { id: number; user_id: number; note: string; created_at: string; name: string; email: string };
type Client = {
  user_id: number;
  name: string;
  email: string;
  status: 'approved' | 'rejected' | 'frozen' | 'pending';
  upload_enabled: boolean;
  quota_bytes: number;
  used_bytes: number;
  file_count: number;
  delivery_count: number;
};
type Ev = { id: number; kind: string; detail: string; created_at: string; name: string | null };

const GB = 1024 ** 3;
const statusLabel: Record<string, string> = {
  approved: 'Onaylı',
  frozen: 'Donduruldu',
  rejected: 'Reddedildi',
  pending: 'Beklemede',
};
const eventText: Record<string, (d: string) => string> = {
  request: (d) => `yükleme izni istedi${d ? `: "${d}"` : ''}`,
  approved: (d) => `onaylandı (${d})`,
  rejected: () => 'reddedildi',
  frozen: () => 'donduruldu',
  unfrozen: () => 'yeniden açıldı',
  upload: (d) => `yükledi: ${d}`,
  delete_file: (d) => `sildi: ${d}`,
  delete_folder: (d) => `klasör sildi: ${d}`,
  delivery: (d) => `için teslim yüklendi: ${d}`,
  delete_delivery: (d) => `teslim dosyası kaldırıldı: ${d}`,
  delivery_approved: (d) => `teslimi onayladı: ${d}`,
  delivery_revision: (d) => `düzeltme istedi: ${d}`,
};

// compact: menüdeki Müşteri Paneli sayfası için yalnızca müşteri listesi.
export default function PanelAdmin({ driveResult, compact = false }: { driveResult?: string | null; compact?: boolean }) {
  const { token } = useAuth();
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [requests, setRequests] = useState<Req[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [events, setEvents] = useState<Ev[]>([]);
  const [quota, setQuota] = useState<Record<number, string>>({});
  const [openClient, setOpenClient] = useState<{ id: number; focus: 'files' | 'delivery' } | null>(null);
  const [profileId, setProfileId] = useState<number | null>(null);
  const closeProfile = useCallback(() => setProfileId(null), []);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(
    async <T,>(path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown) => {
      setError(null);
      try {
        return await apiFetch<T>(path, { method, token, body });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'İşlem başarısız.');
        return null;
      }
    },
    [token]
  );

  const load = useCallback(async () => {
    const [d, r, c, e] = await Promise.all([
      call<DriveStatus>('/api/panel-admin/drive'),
      call<{ requests: Req[] }>('/api/panel-admin/requests'),
      call<{ clients: Client[] }>('/api/panel-admin/clients'),
      call<{ events: Ev[] }>('/api/panel-admin/events'),
    ]);
    if (d) setDrive(d);
    if (r) setRequests(r.requests);
    if (c) setClients(c.clients);
    if (e) setEvents(e.events);
  }, [call]);
  useEffect(() => {
    load();
    // Yeni istek bildirimi gelince listeyi yenile.
    window.addEventListener(PANEL_REQUESTS_EVENT, load);
    return () => window.removeEventListener(PANEL_REQUESTS_EVENT, load);
  }, [load]);

  async function connectDrive() {
    const d = await call<{ url: string }>('/api/panel-admin/drive/connect', 'POST');
    if (d) window.location.href = d.url;
  }

  async function decide(r: Req, approve: boolean) {
    if (approve) {
      const gb = Number(quota[r.id] || 50);
      if (await call(`/api/panel-admin/requests/${r.id}/approve`, 'POST', { quotaGb: gb })) {
        load();
        window.dispatchEvent(new Event(PANEL_REQUESTS_EVENT + ':refresh'));
      }
    } else if (confirm(`${r.name} isteği reddedilsin mi?`)) {
      if (await call(`/api/panel-admin/requests/${r.id}/reject`, 'POST')) {
        load();
        window.dispatchEvent(new Event(PANEL_REQUESTS_EVENT + ':refresh'));
      }
    }
  }

  async function update(c: Client, body: Record<string, unknown>) {
    if (await call(`/api/panel-admin/clients/${c.user_id}`, 'PUT', body)) load();
  }

  return (
    <div className="space-y-10">
      <UserProfileModal userId={profileId} onClose={closeProfile} />
      {driveResult === 'ok' && <p className="text-sm text-green-400">Google Drive bağlandı.</p>}
      {driveResult === 'error' && <p className="text-sm text-red-400">Google Drive bağlanamadı, tekrar deneyin.</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {!compact && (
        <>
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <p className="font-display font-semibold text-paper">Google Drive</p>
          <p className="mt-1 text-sm text-white/50">
            {!drive
              ? '...'
              : !drive.configured
                ? 'Sunucuda Google bilgileri tanımlı değil (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).'
                : drive.connected
                  ? `Bağlı: ${drive.email || 'hesap'} · dosyalar "Process Media Müşteriler" klasörüne gider`
                  : 'Bağlı değil. Müşteri onayı ve yükleme için önce Drive bağlanmalı.'}
          </p>
        </div>
        {drive?.configured && (
          <button onClick={connectDrive} className={drive.connected ? 'btn-noir-outline !py-2.5' : 'btn-noir !py-2.5'}>
            {drive.connected ? 'Yeniden bağla' : "Google Drive'ı bağla"}
          </button>
        )}
      </div>

      <div>
        <p className="font-display text-xl font-semibold text-paper">Bekleyen istekler ({requests.length})</p>
        <div className="mt-4 space-y-3">
          {requests.length === 0 && <p className="text-white/50">Bekleyen istek yok.</p>}
          {requests.map((r) => (
            <div key={r.id} className="card flex flex-wrap items-center justify-between gap-4 p-5 text-sm">
              <div className="min-w-0">
                <button onClick={() => setProfileId(r.user_id)} className="text-left font-semibold text-paper hover:underline">
                  {r.name} <span className="font-normal text-white/40">{r.email}</span>
                </button>
                {r.note && <p className="mt-1 text-white/60">“{r.note}”</p>}
                <p className="mt-1 text-xs text-white/30">{new Date(r.created_at).toLocaleString('tr-TR')}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="2048"
                  value={quota[r.id] ?? '50'}
                  onChange={(e) => setQuota({ ...quota, [r.id]: e.target.value })}
                  className="input-field !w-20 !py-2 text-center"
                />
                <span className="text-white/50">GB</span>
                <button onClick={() => decide(r, true)} className="btn-noir !px-5 !py-2">Onayla</button>
                <button onClick={() => decide(r, false)} className="btn-noir-outline !px-5 !py-2">Reddet</button>
              </div>
            </div>
          ))}
        </div>
      </div>

        </>
      )}

      <div>
        <p className="font-display text-xl font-semibold text-paper">Müşteriler ({clients.length})</p>
        <div className="mt-4 space-y-3">
          {clients.length === 0 && <p className="text-white/50">Henüz müşteri yok.</p>}
          {clients.map((c) => {
            const pct = c.quota_bytes ? Math.min(100, (c.used_bytes / c.quota_bytes) * 100) : 0;
            return (
              <div key={c.user_id} className="card p-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <button onClick={() => setProfileId(c.user_id)} className="text-left font-semibold text-paper hover:underline">
                      {c.name} <span className="font-normal text-white/40">{c.email}</span>
                    </button>
                    <p className="mt-1 text-white/50">
                      <span className={c.status === 'approved' ? 'text-green-400' : 'text-yellow-300/80'}>
                        {statusLabel[c.status]}
                      </span>
                      {' · '}
                      {c.file_count} dosya · {formatBytes(c.used_bytes)} / {formatBytes(c.quota_bytes)}
                      {c.status === 'approved' && !c.upload_enabled && ' · yükleme kapalı'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3 text-white/60">
                    <button onClick={() => setProfileId(c.user_id)} className="hover:text-white">Profil</button>
                    <button
                      onClick={() => setOpenClient(openClient?.id === c.user_id && openClient.focus === 'files' ? null : { id: c.user_id, focus: 'files' })}
                      className="font-semibold text-paper hover:text-white"
                    >
                      {openClient?.id === c.user_id ? 'Dosyaları gizle' : `Dosyalar (${c.file_count})`}
                    </button>
                    <button
                      onClick={() => setOpenClient({ id: c.user_id, focus: 'delivery' })}
                      className="font-semibold text-accent-400 hover:text-accent-300"
                    >
                      Teslim videosu{c.delivery_count ? ` (${c.delivery_count})` : ''}
                    </button>
                    {c.status === 'approved' && (
                      <button onClick={() => update(c, { uploadEnabled: !c.upload_enabled })} className="hover:text-white">
                        {c.upload_enabled ? 'Yüklemeyi kapat' : 'Yüklemeyi aç'}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const gb = prompt('Yeni kota (GB)', String(Math.round(c.quota_bytes / GB)));
                        if (gb) update(c, { quotaGb: Number(gb) });
                      }}
                      className="hover:text-white"
                    >
                      Kota
                    </button>
                    {c.status === 'approved' && (
                      <button onClick={() => confirm(`${c.name} dondurulsun mu?`) && update(c, { status: 'frozen' })} className="hover:text-red-400">
                        Dondur
                      </button>
                    )}
                    {c.status === 'frozen' && (
                      <button onClick={() => update(c, { status: 'approved' })} className="hover:text-white">
                        Dondurmayı kaldır
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full ${pct > 90 ? 'bg-red-500' : 'bg-accent-500'}`} style={{ width: `${pct}%` }} />
                </div>
                {openClient?.id === c.user_id && (
                  <ClientFiles userId={c.user_id} userName={c.name} focus={openClient.focus} onChange={load} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {!compact && (
      <div>
        <p className="font-display text-xl font-semibold text-paper">Son hareketler</p>
        <div className="card mt-4 divide-y divide-white/5 text-sm">
          {events.length === 0 && <p className="p-5 text-white/50">Henüz hareket yok.</p>}
          {events.map((e) => (
            <div key={e.id} className="flex justify-between gap-4 px-5 py-3">
              <span className="min-w-0 truncate text-white/70">
                <span className="text-paper">{e.name || 'Silinmiş kullanıcı'}</span> {(eventText[e.kind] || ((d: string) => `${e.kind} ${d}`))(e.detail)}
              </span>
              <span className="shrink-0 text-white/30">{new Date(e.created_at).toLocaleString('tr-TR')}</span>
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  );
}

type TreeFolder = { id: number; parent_id: number | null; name: string };
type TreeFile = PanelFile & {
  folder_id: number | null;
  review_status?: 'pending' | 'approved' | 'revision' | null;
  review_note?: string | null;
  reviewed_at?: string | null;
  group_name?: string | null;
};

// Bir müşterinin dosyaları iki bölüm halinde: müşterinin yükledikleri ve bizim teslim ettiklerimiz.
function ClientFiles({ userId, userName, focus, onChange }: { userId: number; userName: string; focus: 'files' | 'delivery'; onChange: () => void }) {
  const { token } = useAuth();
  const [data, setData] = useState<{ folders: TreeFolder[]; files: TreeFile[]; deliveries: TreeFile[] } | null>(null);
  const [preview, setPreview] = useState<TreeFile | null>(null);
  const { uploads, enqueue } = useUploads();
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const deliveryRef = useRef<HTMLDivElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const closePreview = useCallback(() => setPreview(null), []);

  const load = useCallback(() => {
    apiFetch<{ folders: TreeFolder[]; files: TreeFile[]; deliveries: TreeFile[] }>(`/api/panel-admin/clients/${userId}/items`, { token })
      .then(setData)
      .catch(() => setData({ folders: [], files: [], deliveries: [] }));
  }, [userId, token]);
  useEffect(load, [load]);
  useEffect(() => {
    const onDone = (e: Event) => {
      const t = (e as CustomEvent).detail;
      if (t?.kind === 'delivery' && t.userId === userId) {
        load();
        onChange();
      }
    };
    window.addEventListener(UPLOAD_DONE_EVENT, onDone);
    return () => window.removeEventListener(UPLOAD_DONE_EVENT, onDone);
  }, [load, onChange, userId]);
  // Müşteri onay/düzeltme verdiğinde (bildirim kontrolü değişiklik yakalayınca) sayfa
  // yenilenmeden teslim kartları güncellenir.
  useEffect(() => {
    window.addEventListener(PANEL_REQUESTS_EVENT, load);
    return () => window.removeEventListener(PANEL_REQUESTS_EVENT, load);
  }, [load]);

  useEffect(() => {
    if (focus === 'delivery' && data) deliveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focus, data]);

  // Dosyalar tek tek, klasörler "Teslim Edilenler/<klasör>" altında gruplanarak gönderilir.
  function send(picked: PickedFile[]) {
    if (!picked.length) return;
    setErr(null);
    const groups = new Map<string, File[]>();
    for (const p of picked) {
      const key = p.dirs.join(' - ');
      groups.set(key, [...(groups.get(key) || []), p.file]);
    }
    for (const [group, files] of groups) {
      enqueue(files, {
        kind: 'delivery',
        userId,
        groupName: group || null,
        label: `Teslim → ${userName}${group ? ` / ${group}` : ''}`,
      });
    }
    if (input.current) input.current.value = '';
    if (folderInput.current) folderInput.current.value = '';
  }
  const myUploads = uploads.filter(
    (u) => u.target.kind === 'delivery' && u.target.userId === userId && (u.status === 'queued' || u.status === 'uploading' || u.status === 'paused')
  );

  async function removeDelivery(f: TreeFile) {
    if (!confirm(`"${f.name}" teslim dosyası kaldırılsın mı? Müşteri artık göremez.`)) return;
    try {
      await apiFetch(`/api/panel-admin/deliveries/${f.id}`, { method: 'DELETE', token });
      load();
      onChange();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Silinemedi.');
    }
  }

  if (!data) return <p className="mt-4 text-white/40">Yükleniyor...</p>;

  const tile = (f: TreeFile, extra?: React.ReactNode) => (
    <div key={`f${f.id}`} className="group overflow-hidden rounded-xl bg-white/[0.04]">
      <button onClick={() => setPreview(f)} className="block w-full" title="Önizle">
        <FileThumb file={f} className="aspect-video w-full !rounded-none" />
      </button>
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <span className="min-w-0">
          <span className="block truncate text-white/80">{f.name}</span>
          <span className="text-white/30">
            {formatBytes(f.size_bytes)} · {new Date(f.created_at).toLocaleDateString('tr-TR')}
          </span>
        </span>
        <span className="flex shrink-0 gap-2">
          <a href={f.download_url} className="text-white/60 hover:text-white">İndir</a>
          {extra}
        </span>
      </div>
    </div>
  );

  const render = (parent: number | null, depth: number): React.ReactNode => {
    const files = data.files.filter((f) => f.folder_id === parent);
    return (
      <>
        {files.length > 0 && (
          <div style={{ paddingLeft: depth * 18 }} className="grid grid-cols-2 gap-3 py-2 sm:grid-cols-3 lg:grid-cols-4">
            {files.map((f) => tile(f))}
          </div>
        )}
        {data.folders
          .filter((f) => f.parent_id === parent)
          .map((f) => (
            <div key={`d${f.id}`}>
              <p style={{ paddingLeft: depth * 18 }} className="py-1 text-paper">📁 {f.name}</p>
              {render(f.id, depth + 1)}
            </div>
          ))}
      </>
    );
  };

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-xl bg-white/[0.03] p-4">
        <p className="mb-2 font-semibold text-paper">Müşterinin yükledikleri ({data.files.length})</p>
        {!data.folders.length && !data.files.length ? <p className="text-white/40">Henüz dosya yüklemedi.</p> : render(null, 0)}
      </div>

      <div
        ref={deliveryRef}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          fromDrop(e.dataTransfer).then(send);
        }}
        className={`rounded-xl border p-4 transition ${
          dragging
            ? 'border-accent-500 bg-accent-500/10'
            : focus === 'delivery'
              ? 'border-accent-500/50 bg-accent-500/[0.04]'
              : 'border-white/10 bg-white/[0.03]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold text-paper">Teslim edilenler ({data.deliveries.length})</p>
          <div className="flex gap-2">
            <button onClick={() => folderInput.current?.click()} className="btn-noir-outline !px-4 !py-2 text-sm">Klasör yükle</button>
            <button onClick={() => input.current?.click()} className="btn-noir !px-4 !py-2 text-sm">Teslim videosu yükle</button>
          </div>
          <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && send(fromInput(e.target.files))} />
          <input
            ref={folderInput}
            type="file"
            multiple
            hidden
            {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
            onChange={(e) => e.target.files && send(fromInput(e.target.files))}
          />
        </div>
        <p className="mt-1 text-xs text-white/40">Dosya veya klasörleri buraya sürükleyip bırakabilirsiniz. Buraya yüklediğiniz dosyaları müşteri panelinde &quot;Teslim edilenler&quot; bölümünde izleyip indirebilir ve e-posta ile haberdar edilir. Müşterinin kotasından düşmez.</p>
        {myUploads.length > 0 && (
          <p className="mt-3 text-xs text-white/60">
            {myUploads.length} dosya yükleniyor · sol alttaki kutudan duraklatıp devam ettirebilirsiniz.
          </p>
        )}
        {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
        {data.deliveries.length === 0 ? (
          <p className="mt-3 text-white/40">Henüz teslim edilen dosya yok.</p>
        ) : (
          <div className="mt-3 space-y-5">
            {[...new Set(data.deliveries.map((f) => f.group_name || ''))]
              .sort((a, b) => (a === '' ? -1 : b === '' ? 1 : 0))
              .map((group) => (
                <div key={group || '_'}>
                  {group && <p className="mb-2 text-sm font-semibold text-paper">📁 {group}</p>}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {data.deliveries
                      .filter((f) => (f.group_name || '') === group)
                      .map((f) => (
                        <div key={`dl${f.id}`} className="space-y-1.5">
                          {tile(f, <button onClick={() => removeDelivery(f)} className="text-white/40 hover:text-red-400">Kaldır</button>)}
                          <ReviewBadge f={f} />
                        </div>
                      ))}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
      <PanelFilePreview file={preview} onClose={closePreview} />
    </div>
  );
}

function ReviewBadge({ f }: { f: TreeFile }) {
  if (f.review_status === 'approved')
    return <p className="rounded-lg bg-green-500/10 px-3 py-1.5 text-xs text-green-400">✓ Müşteri onayladı</p>;
  if (f.review_status === 'revision')
    return (
      <div className="rounded-lg bg-yellow-400/10 px-3 py-1.5 text-xs text-yellow-300">
        <p className="font-semibold">Düzeltme istendi</p>
        {f.review_note && <p className="mt-0.5 whitespace-pre-line text-yellow-100/80">{f.review_note}</p>}
      </div>
    );
  return <p className="px-1 text-xs text-white/40">Müşteri onayı bekleniyor</p>;
}
