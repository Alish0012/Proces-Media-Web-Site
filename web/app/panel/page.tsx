'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { CAMERA_MESSAGE, formatBytes, isCameraCapture } from '@/lib/panelUpload';
import { UPLOAD_DONE_EVENT, useUploads } from '@/lib/upload-context';
import { PickedFile, fromDrop, fromInput } from '@/lib/folderFiles';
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
            <Suspense fallback={null}>
              <ClientTabs me={me} onChange={loadMe} />
            </Suspense>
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
  const { uploads, enqueue } = useUploads();
  const [view, setView] = useState<'folders' | 'all'>('folders');
  const [allFiles, setAllFiles] = useState<(FileItem & { folder_name: string | null; folder_id: number | null })[] | null>(null);
  const [preview, setPreview] = useState<FileItem | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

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

  const loadAll = useCallback(async () => {
    try {
      const d = await apiFetch<{ files: (FileItem & { folder_name: string | null; folder_id: number | null })[] }>('/api/panel/all-files', { token });
      setAllFiles(d.files);
    } catch (err) {
      setError(errMsg(err));
    }
  }, [token]);
  useEffect(() => {
    if (view === 'all') loadAll();
  }, [view, loadAll]);

  // Yükleme bittiğinde (bu sayfadayken veya başka sayfadan dönülmüşken) listeyi yenile.
  useEffect(() => {
    const onDone = () => {
      load();
      if (view === 'all') loadAll();
      onChange();
    };
    window.addEventListener(UPLOAD_DONE_EVENT, onDone);
    return () => window.removeEventListener(UPLOAD_DONE_EVENT, onDone);
  }, [load, loadAll, view, onChange]);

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

  // Dosya ve klasörler: klasör yapısı mevcut klasörün altında aynen kurulur
  // (aynı adlı klasör varsa yenisi açılmaz, içine eklenir).
  async function startUploads(picked: PickedFile[]) {
    if (!token || !picked.length) return;
    setError(null);
    if (picked.some((p) => isCameraCapture(p.file))) setError(CAMERA_MESSAGE);
    const active = uploads.filter((u) => u.status === 'queued' || u.status === 'uploading' || u.status === 'paused');
    const ok = picked.filter(
      (p) => !isCameraCapture(p.file) && !active.some((u) => u.name === p.file.name && u.size === p.file.size)
    );
    if (ok.length < picked.length && !picked.some((p) => isCameraCapture(p.file)))
      setError('Bazı dosyalar zaten yükleniyor, ikinci kez eklenmedi.');
    if (!ok.length) return;

    const base = items?.path.map((p) => p.name) || [];
    const folderIds = new Map<string, number | null>([['', folderId]]);
    const groups = new Map<string, File[]>();
    try {
      for (const p of ok) {
        let parentKey = '';
        for (const dir of p.dirs) {
          const key = parentKey ? `${parentKey}/${dir}` : dir;
          if (!folderIds.has(key)) {
            const d = await apiFetch<{ folder: Folder }>('/api/panel/folders', {
              method: 'POST',
              token,
              body: { name: dir, parentId: folderIds.get(parentKey), reuse: true },
            });
            folderIds.set(key, d.folder.id);
          }
          parentKey = key;
        }
        groups.set(parentKey, [...(groups.get(parentKey) || []), p.file]);
      }
    } catch (err) {
      setError(errMsg(err));
      return;
    }
    if (folderIds.size > 1) load();
    for (const [key, files] of groups) {
      const label = [...(base.length ? base : ['Ana klasör']), ...(key ? key.split('/') : [])].join(' / ');
      enqueue(files, { kind: 'panel', folderId: folderIds.get(key) ?? null, label });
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
        if (canUpload && e.dataTransfer.items.length) fromDrop(e.dataTransfer).then(startUploads);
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
              <button onClick={() => folderInput.current?.click()} className="btn-noir-outline !px-5 !py-2.5 text-sm">
                Klasör yükle
              </button>
              <button onClick={() => fileInput.current?.click()} className="btn-noir !px-5 !py-2.5 text-sm">
                Dosya yükle
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) startUploads(fromInput(e.target.files));
                  e.target.value = '';
                }}
              />
              <input
                ref={folderInput}
                type="file"
                multiple
                hidden
                {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                onChange={(e) => {
                  if (e.target.files?.length) startUploads(fromInput(e.target.files));
                  e.target.value = '';
                }}
              />
            </>
          )}
        </div>
      </div>

      {!canUpload && <p className="text-sm text-yellow-300/80">Yükleme izniniz şu an kapalı. Dosyalarınızı görebilir ve silebilirsiniz.</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {uploads.some((u) => u.target.kind === 'panel' && u.status !== 'done' && u.status !== 'canceled' && u.status !== 'error') && (
        <p className="text-sm text-white/50">Yükleme sürüyor; sol alttaki kutudan izleyebilir, duraklatabilir veya iptal edebilirsiniz. Başka sayfaya geçseniz de devam eder.</p>
      )}

      <div className="flex gap-2 text-sm">
        <button onClick={() => setView('folders')} className={view === 'folders' ? 'font-semibold text-paper underline underline-offset-8' : 'text-white/50 hover:text-white'}>
          Klasörler
        </button>
        <span className="text-white/20">|</span>
        <button onClick={() => setView('all')} className={view === 'all' ? 'font-semibold text-paper underline underline-offset-8' : 'text-white/50 hover:text-white'}>
          Tüm yüklediklerim
        </button>
      </div>

      {view === 'all' && (
        <div className="card p-2">
          {allFiles === null && <p className="p-6 text-white/40">Yükleniyor...</p>}
          {allFiles?.length === 0 && <p className="p-10 text-center text-white/40">Henüz dosya yüklemediniz.</p>}
          {allFiles?.map((f) => (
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
                <span className="min-w-0">
                  <span className="block truncate text-white/80">{f.name}</span>
                  <span className="block truncate text-xs text-white/40">📁 {f.folder_name || 'Ana klasör'}</span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-4 text-sm" onClick={(e) => e.stopPropagation()}>
                <span className="text-white/40">{formatBytes(f.size_bytes)}</span>
                <span className="hidden text-white/30 sm:inline">{new Date(f.created_at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <a href={f.download_url} className="text-white/60 hover:text-white">İndir</a>
              </span>
            </div>
          ))}
        </div>
      )}

      {view === 'folders' && (
      <div
        className={`card min-h-[240px] p-2 transition ${dragging ? 'border-accent-500 bg-accent-500/5' : ''}`}
      >
        {items && items.folders.length === 0 && items.files.length === 0 && (
          <p className="p-10 text-center text-white/40">
            {canUpload ? 'Bu klasör boş. Dosyaları veya klasörleri buraya sürükleyip bırakabilirsiniz.' : 'Bu klasör boş.'}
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
      )}
      <PanelFilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

type Delivery = PanelFile & {
  review_status: 'pending' | 'approved' | 'revision' | null;
  review_note: string | null;
  reviewed_at: string | null;
  group_name: string | null;
};

// Teslimleri klasörüne göre grupla (klasörsüz olanlar en üstte).
function groupDeliveries(list: Delivery[]) {
  const map = new Map<string, Delivery[]>();
  for (const d of list) map.set(d.group_name || '', [...(map.get(d.group_name || '') || []), d]);
  return [...map.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0));
}

// Onaylı müşteri: kendi yükledikleri ve Proces Media'nın teslim ettikleri iki ayrı sekmede.
// Sekme adresteki ?tab=teslim ile de seçilir (menüdeki alt maddeler buraya gelir).
function ClientTabs({ me, onChange }: { me: Me; onChange: () => void }) {
  const { token } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const tab = params.get('tab') === 'teslim' ? 'deliveries' : 'uploads';
  const setTab = (t: 'uploads' | 'deliveries') => router.replace(t === 'deliveries' ? '/panel?tab=teslim' : '/panel', { scroll: false });
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null);
  const [preview, setPreview] = useState<PanelFile | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);

  const loadDeliveries = useCallback(() => {
    if (!token) return;
    apiFetch<{ files: Delivery[] }>('/api/panel/deliveries', { token })
      .then((d) => setDeliveries(d.files))
      .catch(() => setDeliveries([]));
  }, [token]);
  useEffect(loadDeliveries, [loadDeliveries]);
  // Yeni teslim dosyası gelince sayfa yenilenmeden görünsün: sekme açıkken 20 sn'de bir,
  // sekmeye geri dönülünce hemen kontrol et.
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && loadDeliveries();
    const timer = setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [loadDeliveries]);

  const waiting = deliveries?.filter((d) => d.review_status === 'pending').length || 0;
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
          {waiting > 0 && <span className="ml-2 rounded-full bg-accent-500 px-2 py-0.5 text-[10px] text-white">{waiting} onay bekliyor</span>}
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
            <div className="space-y-8">
              {groupDeliveries(deliveries).map(([group, list]) => (
                <div key={group || '_'}>
                  {group && (
                    <p className="mb-3 flex items-center gap-2 font-semibold text-paper">
                      <span>📁</span> {group} <span className="text-sm font-normal text-white/40">({list.length})</span>
                    </p>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((f) => (
                      <DeliveryCard key={f.id} f={f} onPreview={() => setPreview(f)} onReviewed={loadDeliveries} />
                    ))}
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

function DeliveryCard({ f, onPreview, onReviewed }: { f: Delivery; onPreview: () => void; onReviewed: () => void }) {
  const { token } = useAuth();
  const [mode, setMode] = useState<'idle' | 'revision'>('idle');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function review(action: 'approve' | 'revision') {
    if (action === 'approve' && !confirm(`"${f.name}" teslimini onaylıyor musunuz?`)) return;
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/api/panel/deliveries/${f.id}/review`, { method: 'POST', token, body: { action, note } });
      setMode('idle');
      setNote('');
      onReviewed();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl bg-white/[0.04]">
      <button onClick={onPreview} className="block w-full" title="İzle">
        <FileThumb file={f} className="aspect-video w-full !rounded-none" />
      </button>
      <div className="flex items-center justify-between gap-3 px-4 pt-3 text-sm">
        <span className="min-w-0">
          <span className="block truncate text-paper">{f.name}</span>
          <span className="text-xs text-white/40">
            {formatBytes(f.size_bytes)} · {new Date(f.created_at).toLocaleDateString('tr-TR')}
          </span>
        </span>
        <a href={f.download_url} className="btn-noir-outline shrink-0 !px-4 !py-2 text-xs">İndir</a>
      </div>
      <div className="mt-auto space-y-2 p-4 pt-3 text-sm">
        {f.review_status === 'approved' && <p className="rounded-lg bg-green-500/10 px-3 py-2 text-green-400">✓ Onayladınız</p>}
        {f.review_status === 'revision' && (
          <div className="rounded-lg bg-yellow-400/10 px-3 py-2 text-yellow-300">
            <p className="font-semibold">Düzeltme istediniz</p>
            {f.review_note && <p className="mt-0.5 whitespace-pre-line text-xs text-yellow-100/80">{f.review_note}</p>}
          </div>
        )}
        {f.review_status !== 'approved' && mode === 'idle' && (
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => review('approve')} className="btn-noir flex-1 !py-2 text-xs disabled:opacity-50">
              Onayla
            </button>
            <button disabled={busy} onClick={() => setMode('revision')} className="btn-noir-outline flex-1 !py-2 text-xs">
              {f.review_status === 'revision' ? 'Yeni düzeltme iste' : 'Düzeltme iste'}
            </button>
          </div>
        )}
        {mode === 'revision' && (
          <div className="space-y-2">
            <textarea
              autoFocus
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Neyin değişmesini istiyorsunuz? (örn. 0:45'teki yazı hatalı, müzik daha kısık olsun)"
              className="input-field resize-none text-sm"
            />
            <div className="flex gap-2">
              <button disabled={busy || !note.trim()} onClick={() => review('revision')} className="btn-noir flex-1 !py-2 text-xs disabled:opacity-50">
                Düzeltme talebini gönder
              </button>
              <button onClick={() => setMode('idle')} className="btn-noir-outline !px-4 !py-2 text-xs">Vazgeç</button>
            </div>
          </div>
        )}
        {err && <p className="text-xs text-red-400">{err}</p>}
      </div>
    </div>
  );
}
