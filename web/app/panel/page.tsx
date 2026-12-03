'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { CAMERA_MESSAGE, formatBytes, isCameraCapture, uploadToPanel } from '@/lib/panelUpload';
import PanelAdmin from '@/components/PanelAdmin';
import PanelFilePreview, { FileThumb, PanelFile } from '@/components/PanelFilePreview';

type Me = {
  status: 'none' | 'pending' | 'approved' | 'rejected' | 'frozen';
  uploadEnabled: boolean;
  quotaBytes: number;
  usedBytes: number;
  lastRequest: { note: string; status: string; created_at: string } | null;
};
type Folder = { id: number; name: string };
type FileItem = PanelFile;
type Items = { path: Folder[]; folders: Folder[]; files: FileItem[] };
type Upload = { key: string; name: string; size: number; sent: number; error?: string; done?: boolean; abort: AbortController };

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'İşlem başarısız.');

export default function ClientPanelPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  useEffect(() => {
    if (!loading && !user) router.push('/giris?next=/panel');
  }, [loading, user, router]);

  const loadMe = useCallback(async () => {
    if (!token || isAdmin) return;
    setMe(await apiFetch<Me>('/api/panel/me', { token }));
  }, [token, isAdmin]);
  useEffect(() => {
    loadMe().catch(() => {});
  }, [loadMe]);

  if (loading || !user) return null;

  // Yöneticiler bu sayfada tüm müşterileri, istekleri ve dosyaları yönetir.
  if (isAdmin) {
    return (
      <PageTransition>
        <section className="container-page py-20">
          <span className="section-label">Müşteri Paneli</span>
          <div className="mt-6">
            <PanelAdmin compact />
          </div>
        </section>
      </PageTransition>
    );
  }

  if (!me) return null;

  return (
    <PageTransition>
      <section className="container-page py-20">
        <span className="section-label">Müşteri Paneli</span>
        <h1 className="font-display mt-4 text-4xl font-semibold sm:text-5xl">Dosyalarım</h1>
        <div className="mt-10">
          {me.status === 'approved' ? (
            <ClientTabs me={me} onChange={loadMe} />
          ) : (
            <AccessGate me={me} onChange={loadMe} />
          )}
        </div>
      </section>
    </PageTransition>
  );
}

function AccessGate({ me, onChange }: { me: Me; onChange: () => void }) {
  const { token } = useAuth();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/panel/request', { method: 'POST', token, body: { note } });
      onChange();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  if (me.status === 'pending') {
    return (
      <div className="card max-w-xl p-8">
        <p className="font-display text-xl font-semibold text-paper">İsteğiniz inceleniyor</p>
        <p className="mt-3 text-white/60">
          Yükleme izni isteğiniz bize ulaştı. Onaylandığında e-posta ile haber vereceğiz.
        </p>
        {me.lastRequest?.note && <p className="mt-4 text-sm text-white/40">Notunuz: {me.lastRequest.note}</p>}
      </div>
    );
  }
  if (me.status === 'frozen') {
    return (
      <div className="card max-w-xl p-8">
        <p className="font-display text-xl font-semibold text-paper">Paneliniz donduruldu</p>
        <p className="mt-3 text-white/60">Ayrıntı için bizimle iletişime geçin.</p>
      </div>
    );
  }
  return (
    <form onSubmit={send} className="card max-w-xl space-y-4 p-8">
      <p className="font-display text-xl font-semibold text-paper">
        {me.status === 'rejected' ? 'İsteğiniz onaylanmadı' : 'Dosya yüklemek için izin isteyin'}
      </p>
      <p className="text-white/60">
        {me.status === 'rejected'
          ? 'İsterseniz kısa bir açıklamayla tekrar istek gönderebilirsiniz.'
          : 'Ham video ve fotoğraflarınızı bize buradan güvenle iletebilirsiniz. İsteğinizi onayladığımızda yükleme açılır.'}
      </p>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        rows={3}
        placeholder="Kısa not (örn. Düğün videosu ham kayıtları)"
        className="input-field"
      />
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button type="submit" disabled={busy} className="btn-noir disabled:opacity-50">
        {busy ? 'Gönderiliyor...' : 'Yükleme izni iste'}
      </button>
    </form>
  );
}

function FileManager({ me, onChange }: { me: Me; onChange: () => void }) {
  const { token } = useAuth();
  const [folderId, setFolderId] = useState<number | null>(null);
  const [items, setItems] = useState<Items | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [preview, setPreview] = useState<FileItem | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const q = folderId ? `?folder=${folderId}` : '';
      setItems(await apiFetch<Items>(`/api/panel/items${q}`, { token }));
    } catch (err) {
      setError(errMsg(err));
    }
  }, [folderId, token]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
      onChange();
    } catch (err) {
      setError(errMsg(err));
    }
  }

  const newFolder = () => {
    const name = prompt('Klasör adı');
    if (!name?.trim()) return;
    setError(null);
    apiFetch<{ folder: Folder }>('/api/panel/folders', { method: 'POST', token, body: { name, parentId: folderId } })
      .then((d) => setFolderId(d.folder.id))
      .catch((err) => setError(errMsg(err)));
  };
  const renameFolder = (f: Folder) => {
    const name = prompt('Yeni ad', f.name);
    if (name?.trim() && name !== f.name) act(() => apiFetch(`/api/panel/folders/${f.id}`, { method: 'PUT', token, body: { name } }));
  };
  const deleteFolder = (f: Folder) => {
    if (confirm(`"${f.name}" klasörü ve içindeki her şey çöp kutusuna taşınsın mı?`))
      act(() => apiFetch(`/api/panel/folders/${f.id}`, { method: 'DELETE', token }));
  };
  const deleteFile = (f: FileItem) => {
    if (confirm(`"${f.name}" silinsin mi?`)) act(() => apiFetch(`/api/panel/files/${f.id}`, { method: 'DELETE', token }));
  };

  const patch = (key: string, p: Partial<Upload>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...p } : u)));

  async function startUploads(files: FileList | File[]) {
    if (!token) return;
    const target = folderId;
    const all = Array.from(files);
    const blocked = all.filter(isCameraCapture);
    if (blocked.length) setError(CAMERA_MESSAGE);
    const queue = all.filter((f) => !isCameraCapture(f)).map((file) => ({
      file,
      up: { key: `${Date.now()}-${Math.random()}`, name: file.name, size: file.size, sent: 0, abort: new AbortController() },
    }));
    setUploads((list) => [...list, ...queue.map((q) => q.up)]);
    // Sırayla yükle: hepsi aynı anda bağlantıyı paylaşmasın.
    for (const { file, up } of queue) {
      try {
        await uploadToPanel(file, target, token, (sent) => patch(up.key, { sent }), up.abort.signal);
        patch(up.key, { done: true, sent: file.size });
      } catch (err) {
        patch(up.key, { error: (err as Error).name === 'AbortError' ? 'İptal edildi' : errMsg(err) });
      }
      load();
      onChange();
    }
  }

  const canUpload = me.uploadEnabled;
  const pct = me.quotaBytes ? Math.min(100, (me.usedBytes / me.quotaBytes) * 100) : 0;

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        if (!canUpload) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (canUpload && e.dataTransfer.files.length) startUploads(e.dataTransfer.files);
      }}
    >
      <div className="card p-5">
        <div className="flex justify-between text-sm text-white/60">
          <span>Kullanılan alan</span>
          <span>
            {formatBytes(me.usedBytes)} / {formatBytes(me.quotaBytes)}
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full ${pct > 90 ? 'bg-red-500' : 'bg-accent-500'}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap items-center gap-1 text-sm">
          {folderId !== null && (
            <button
              onClick={() => {
                const path = items?.path || [];
                setFolderId(path.length > 1 ? path[path.length - 2].id : null);
              }}
              className="mr-2 rounded-full border border-white/15 px-3 py-1 text-white/70 hover:border-white/40 hover:text-white"
            >
              ← Geri
            </button>
          )}
          <button
            onClick={() => setFolderId(null)}
            className={folderId === null ? 'font-semibold text-paper' : 'text-white/60 hover:text-white'}
          >
            Ana klasör
          </button>
          {items?.path.map((p, i) => (
            <span key={p.id} className="flex items-center gap-1">
              <span className="text-white/30">/</span>
              <button
                onClick={() => setFolderId(p.id)}
                className={i === items.path.length - 1 ? 'font-semibold text-paper' : 'text-white/60 hover:text-white'}
              >
                {p.name}
              </button>
            </span>
          ))}
        </nav>
        <div className="flex gap-2">
          <button onClick={newFolder} className="btn-noir-outline !px-5 !py-2.5 text-sm">
            + Klasör
          </button>
          {canUpload && (
            <>
              <button onClick={() => fileInput.current?.click()} className="btn-noir !px-5 !py-2.5 text-sm">
                Dosya yükle
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) startUploads(e.target.files);
                  e.target.value = '';
                }}
              />
            </>
          )}
        </div>
      </div>

      {!canUpload && <p className="text-sm text-yellow-300/80">Yükleme izniniz şu an kapalı. Dosyalarınızı görebilir ve silebilirsiniz.</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {uploads.length > 0 && (
        <div className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-paper">Yüklemeler</p>
            <button
              onClick={() => setUploads((l) => l.filter((u) => !u.done && !u.error))}
              className="text-xs text-white/40 hover:text-white"
            >
              Bitenleri temizle
            </button>
          </div>
          {uploads.map((u) => (
            <div key={u.key} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="truncate text-white/80">{u.name}</span>
                <span className={`shrink-0 ${u.error ? 'text-red-400' : u.done ? 'text-green-400' : 'text-white/50'}`}>
                  {u.error || (u.done ? 'Tamamlandı' : `${Math.floor((u.sent / u.size) * 100)}%`)}
                  {!u.done && !u.error && (
                    <button onClick={() => u.abort.abort()} className="ml-3 text-white/40 hover:text-red-400">
                      İptal
                    </button>
                  )}
                </span>
              </div>
              {!u.done && !u.error && (
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-accent-500 transition-all" style={{ width: `${(u.sent / u.size) * 100}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div
        className={`card min-h-[240px] p-2 transition ${dragging ? 'border-accent-500 bg-accent-500/5' : ''}`}
      >
        {items && items.folders.length === 0 && items.files.length === 0 && (
          <p className="p-10 text-center text-white/40">
            {canUpload ? 'Bu klasör boş. Dosyaları buraya sürükleyip bırakabilirsiniz.' : 'Bu klasör boş.'}
          </p>
        )}
        {items?.folders.map((f) => (
          <div
            key={f.id}
            role="button"
            tabIndex={0}
            onClick={() => setFolderId(f.id)}
            onKeyDown={(e) => e.key === 'Enter' && setFolderId(f.id)}
            className="group flex cursor-pointer items-center justify-between rounded-xl px-4 py-3 hover:bg-white/5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="text-xl">📁</span>
              <span className="truncate text-paper">{f.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-4 text-sm" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => renameFolder(f)} className="text-white/50 opacity-60 hover:text-white group-hover:opacity-100">Yeniden adlandır</button>
              <button onClick={() => deleteFolder(f)} className="text-white/40 opacity-60 hover:text-red-400 group-hover:opacity-100">Sil</button>
              <button onClick={() => setFolderId(f.id)} className="text-lg text-white/40 group-hover:text-white" aria-label="Klasörü aç">›</button>
            </span>
          </div>
        ))}
        {items?.files.map((f) => (
          <div
            key={f.id}
            role="button"
            tabIndex={0}
            onClick={() => setPreview(f)}
            onKeyDown={(e) => e.key === 'Enter' && setPreview(f)}
            className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-4 py-2.5 hover:bg-white/5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <FileThumb file={f} />
              <span className="truncate text-white/80">{f.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-4 text-sm" onClick={(e) => e.stopPropagation()}>
              <span className="text-white/40">{formatBytes(f.size_bytes)}</span>
              <span className="hidden text-white/30 sm:inline">{new Date(f.created_at).toLocaleDateString('tr-TR')}</span>
              <a href={f.download_url} className="text-white/60 hover:text-white">İndir</a>
              <button onClick={() => deleteFile(f)} className="text-white/40 opacity-60 hover:text-red-400 group-hover:opacity-100">Sil</button>
            </span>
          </div>
        ))}
      </div>
      <PanelFilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

// Onaylı müşteri: kendi yükledikleri ve Proces Media'nın teslim ettikleri iki ayrı sekmede.
function ClientTabs({ me, onChange }: { me: Me; onChange: () => void }) {
  const { token } = useAuth();
  const [tab, setTab] = useState<'uploads' | 'deliveries'>('uploads');
  const [deliveries, setDeliveries] = useState<PanelFile[] | null>(null);
  const [preview, setPreview] = useState<PanelFile | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ files: PanelFile[] }>('/api/panel/deliveries', { token })
      .then((d) => {
        setDeliveries(d.files);
        // Yeni teslim varsa doğrudan o sekmeyi aç.
        if (d.files.length && new URLSearchParams(window.location.search).get('tab') === 'teslim') setTab('deliveries');
      })
      .catch(() => setDeliveries([]));
  }, [token]);

  const tabBtn = (active: boolean) =>
    `rounded-full border px-5 py-2 text-sm transition ${
      active ? 'border-accent-500 bg-accent-500/15 text-white' : 'border-white/15 text-white/60 hover:border-white/30'
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setTab('uploads')} className={tabBtn(tab === 'uploads')}>Yüklediklerim</button>
        <button onClick={() => setTab('deliveries')} className={tabBtn(tab === 'deliveries')}>
          Teslim edilenler{deliveries?.length ? ` (${deliveries.length})` : ''}
        </button>
      </div>
      {tab === 'uploads' ? (
        <FileManager me={me} onChange={onChange} />
      ) : (
        <div className="card min-h-[240px] p-4">
          {deliveries === null && <p className="p-6 text-white/40">Yükleniyor...</p>}
          {deliveries?.length === 0 && (
            <p className="p-10 text-center text-white/40">Projeniz tamamlandığında teslim dosyalarınız burada görünecek.</p>
          )}
          {!!deliveries?.length && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {deliveries.map((f) => (
                <div key={f.id} className="overflow-hidden rounded-xl bg-white/[0.04]">
                  <button onClick={() => setPreview(f)} className="block w-full" title="İzle">
                    <FileThumb file={f} className="aspect-video w-full !rounded-none" />
                  </button>
                  <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-paper">{f.name}</span>
                      <span className="text-xs text-white/40">
                        {formatBytes(f.size_bytes)} · {new Date(f.created_at).toLocaleDateString('tr-TR')}
                      </span>
                    </span>
                    <a href={f.download_url} className="btn-noir shrink-0 !px-4 !py-2 text-xs">İndir</a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <PanelFilePreview file={preview} onClose={closePreview} />
    </div>
  );
}
