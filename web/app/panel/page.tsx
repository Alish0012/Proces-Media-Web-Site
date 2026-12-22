'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { DownloadLink } from '@/lib/download-context';
import { CAMERA_MESSAGE, formatBytes, isCameraCapture } from '@/lib/panelUpload';
import { UPLOAD_DONE_EVENT, isActiveUpload, useUploads } from '@/lib/upload-context';
import { PickedFile, fromDrop, fromInput, splitPicked } from '@/lib/folderFiles';
import { FolderCard, FolderModal } from '@/components/FolderView';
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
type FolderRow = Folder & { file_count: number; size_bytes: number; zip_url: string };
type Items = { path: Folder[]; folders: FolderRow[]; files: FileItem[] };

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
  const { uploads, enqueue, enqueueFolder } = useUploads();
  const [preparing, setPreparing] = useState(false);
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

  // Klasör tek parça yüklenir (listede tek satır); içindeki yapı mevcut klasörün altında
  // aynen kurulur. Aynı adlı klasör varsa yenisi açılmaz, içine eklenir.
  async function startUploads(picked: PickedFile[]) {
    if (!token || !picked.length) return;
    setError(null);
    const allowed = picked.filter((p) => !isCameraCapture(p.file));
    if (allowed.length < picked.length) setError(CAMERA_MESSAGE);
    const { loose, folders } = splitPicked(allowed);
    const active = uploads.filter(isActiveUpload);
    // Ana klasördeyken yükleme o günün tarihli klasörüne gider (yoksa açılır); bir klasörün
    // içindeyken oraya gider.
    let target = folderId;
    let where = items?.path.length ? items.path.map((p) => p.name).join(' / ') : 'Ana klasör';
    if (folderId === null) {
      try {
        const d = await apiFetch<{ folder: Folder }>('/api/panel/folders/today', { method: 'POST', token });
        target = d.folder.id;
        where = d.folder.name;
      } catch (err) {
        setError(errMsg(err));
        return;
      }
      load();
    }

    const fresh = loose.filter((f) => !active.some((u) => !u.folder && u.name === f.name && u.size === f.size));
    if (fresh.length < loose.length) setError('Bazı dosyalar zaten yükleniyor, ikinci kez eklenmedi.');
    if (fresh.length) enqueue(fresh, { kind: 'panel', folderId: target, label: where });

    for (const [name, list] of folders) {
      if (active.some((u) => u.folder && u.name === name && u.folder.total === list.length)) {
        setError(`"${name}" klasörü zaten yükleniyor.`);
        continue;
      }
      const ids = new Map<string, number | null>([['', target]]);
      setPreparing(true);
      try {
        for (const p of list) {
          let key = '';
          for (const dir of p.dirs) {
            const next = key ? `${key}/${dir}` : dir;
            if (!ids.has(next)) {
              const d = await apiFetch<{ folder: Folder }>('/api/panel/folders', {
                method: 'POST',
                token,
                body: { name: dir, parentId: ids.get(key), reuse: true },
              });
              ids.set(next, d.folder.id);
            }
            key = next;
          }
        }
      } catch (err) {
        setError(errMsg(err));
        return;
      } finally {
        setPreparing(false);
      }
      enqueueFolder(
        name,
        list.map((p) => ({ file: p.file, target: { kind: 'panel', folderId: ids.get(p.dirs.join('/')) ?? null, label: where } })),
        { kind: 'panel', folderId: target, label: where }
      );
      load();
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
      {preparing && <p className="text-sm text-white/60">Klasör hazırlanıyor...</p>}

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
                <DownloadLink href={f.download_url} name={f.name} size={f.size_bytes} className="text-white/60 hover:text-white">İndir</DownloadLink>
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
              <span className="min-w-0">
                <span className="block truncate text-paper">{f.name}</span>
                <span className="block text-xs text-white/40">
                  {f.file_count ? `${f.file_count} dosya · ${formatBytes(f.size_bytes)}` : 'Boş klasör'}
                </span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-4 text-sm" onClick={(e) => e.stopPropagation()}>
              {f.file_count > 0 && (
                <DownloadLink zip href={f.zip_url} name={f.name} size={f.size_bytes} className="text-white/60 hover:text-white" title="Klasörün tamamını tek ZIP olarak indir">İndir</DownloadLink>
              )}
              <button onClick={() => renameFolder(f)} className="text-white/50 opacity-60 hover:text-white group-hover:opacity-100">Yeniden adlandır</button>
              <button onClick={() => deleteFolder(f)} className="text-white/40 opacity-60 hover:text-red-400 group-hover:opacity-100">Sil</button>
              <button onClick={() => setFolderId(f.id)} className="text-white/60 hover:text-white">Aç ›</button>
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
              <DownloadLink href={f.download_url} name={f.name} size={f.size_bytes} className="text-white/60 hover:text-white">İndir</DownloadLink>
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
  sub_path: string | null;
};

// Teslimler: tek dosyalar ve klasörler (klasör tek parça gösterilir ve onaylanır).
function splitDeliveries(list: Delivery[]) {
  const singles = list.filter((d) => !d.group_name);
  const groups = new Map<string, Delivery[]>();
  for (const d of list) if (d.group_name) groups.set(d.group_name, [...(groups.get(d.group_name) || []), d]);
  return { singles, groups: [...groups.entries()] };
}

// Klasörün durumu: bir dosyada bile düzeltme varsa düzeltme, hepsi onaylıysa onaylı.
function groupStatus(list: Delivery[]) {
  const revisions = list.filter((d) => d.review_status === 'revision');
  const status: Delivery['review_status'] = revisions.length
    ? 'revision'
    : list.every((d) => d.review_status === 'approved')
      ? 'approved'
      : 'pending';
  return { status, note: [...new Set(revisions.map((d) => d.review_note).filter(Boolean))].join('\n') || null };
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
  const [zips, setZips] = useState<Record<string, string>>({});
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const closeGroup = useCallback(() => setOpenGroup(null), []);

  const loadDeliveries = useCallback(() => {
    if (!token) return;
    apiFetch<{ files: Delivery[]; groups: Record<string, string> }>('/api/panel/deliveries', { token })
      .then((d) => {
        setDeliveries(d.files);
        setZips(d.groups || {});
      })
      // Otomatik yenileme anlık koparsa ekrandaki liste silinmesin.
      .catch(() => setDeliveries((old) => old || []));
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

  const { singles, groups } = splitDeliveries(deliveries || []);
  const unitCount = singles.length + groups.length;
  const waiting =
    singles.filter((d) => d.review_status === 'pending').length +
    groups.filter(([, list]) => groupStatus(list).status === 'pending').length;
  const openFiles = groups.find(([name]) => name === openGroup)?.[1];
  const tabBtn = (active: boolean) =>
    `rounded-full border px-5 py-2 text-sm transition ${
      active ? 'border-accent-500 bg-accent-500/15 text-white' : 'border-white/15 text-white/60 hover:border-white/30'
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setTab('uploads')} className={tabBtn(tab === 'uploads')}>Yüklediklerim</button>
        <button onClick={() => setTab('deliveries')} className={tabBtn(tab === 'deliveries')}>
          Teslim edilenler{unitCount ? ` (${unitCount})` : ''}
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
          {unitCount > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {groups.map(([name, list]) => {
                const { status, note } = groupStatus(list);
                return (
                  <FolderCard key={`g${name}`} name={name} files={list.map(toFolderFile)} zipUrl={zips[name]} onOpen={() => setOpenGroup(name)}>
                    <ReviewActions
                      title={`${name} klasörü`}
                      status={status}
                      note={note}
                      path="/api/panel/deliveries/review-group"
                      body={{ group: name }}
                      onReviewed={loadDeliveries}
                    />
                  </FolderCard>
                );
              })}
              {singles.map((f) => (
                <DeliveryCard key={f.id} f={f} onPreview={() => setPreview(f)} onReviewed={loadDeliveries} />
              ))}
            </div>
          )}
          {openGroup && openFiles && (
            <FolderModal
              name={openGroup}
              files={openFiles.map(toFolderFile)}
              zipUrl={zips[openGroup]}
              onClose={closeGroup}
              renderFile={(f, open) => <DeliveryCard f={f as unknown as Delivery} onPreview={open} onReviewed={loadDeliveries} />}
            />
          )}
        </div>
      )}
      <PanelFilePreview file={preview} onClose={closePreview} />
    </div>
  );
}

const toFolderFile = (d: Delivery) => ({ ...d, path: d.sub_path || '' });

function DeliveryCard({ f, onPreview, onReviewed }: { f: Delivery; onPreview: () => void; onReviewed: () => void }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl bg-white/[0.04]">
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
        <DownloadLink href={f.download_url} name={f.name} size={f.size_bytes} className="btn-noir-outline shrink-0 !px-4 !py-2 text-xs">İndir</DownloadLink>
      </div>
      <div className="mt-auto space-y-2 p-4 pt-3 text-sm">
        <ReviewActions
          title={f.name}
          status={f.review_status}
          note={f.review_note}
          path={`/api/panel/deliveries/${f.id}/review`}
          onReviewed={onReviewed}
        />
      </div>
    </div>
  );
}

// Onayla / Düzeltme iste: tek dosya ya da klasörün tamamı için aynı davranış.
function ReviewActions({
  title,
  status,
  note: currentNote,
  path,
  body,
  onReviewed,
}: {
  title: string;
  status: Delivery['review_status'];
  note: string | null;
  path: string;
  body?: Record<string, unknown>;
  onReviewed: () => void;
}) {
  const { token } = useAuth();
  const [mode, setMode] = useState<'idle' | 'revision'>('idle');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function review(action: 'approve' | 'revision') {
    if (action === 'approve' && !confirm(`"${title}" teslimini onaylıyor musunuz?`)) return;
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(path, { method: 'POST', token, body: { ...body, action, note } });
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
    <>
      {status === 'approved' && <p className="rounded-lg bg-green-500/10 px-3 py-2 text-green-400">✓ Onayladınız</p>}
      {status === 'revision' && (
        <div className="rounded-lg bg-yellow-400/10 px-3 py-2 text-yellow-300">
          <p className="font-semibold">Düzeltme istediniz</p>
          {currentNote && <p className="mt-0.5 whitespace-pre-line text-xs text-yellow-100/80">{currentNote}</p>}
        </div>
      )}
      {status !== 'approved' && mode === 'idle' && (
        <div className="flex gap-2">
          <button disabled={busy} onClick={() => review('approve')} className="btn-noir flex-1 !px-3 !py-2 text-xs disabled:opacity-50">
            Onayla
          </button>
          <button disabled={busy} onClick={() => setMode('revision')} className="btn-noir-outline flex-1 !px-3 !py-2 text-xs">
            {status === 'revision' ? 'Yeni düzeltme iste' : 'Düzeltme iste'}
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
    </>
  );
}
