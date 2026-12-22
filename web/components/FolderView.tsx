'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import PanelFilePreview, { FileThumb, PanelFile } from '@/components/PanelFilePreview';
import { DownloadLink } from '@/lib/download-context';
import { formatBytes } from '@/lib/panelUpload';

// path: klasörün içindeki alt klasör yolu ("" = klasörün kökü)
export type FolderFile = PanelFile & { path: string };

const isVisual = (f: PanelFile) => /^(image|video)\//.test(f.mime_type);

// Klasör tek bir kart olarak görünür: Aç (içini önizle) ve İndir (tamamı tek ZIP).
export function FolderCard({
  name,
  files,
  zipUrl,
  onOpen,
  children,
}: {
  name: string;
  files: FolderFile[];
  zipUrl?: string;
  onOpen: () => void;
  children?: React.ReactNode;
}) {
  const bytes = files.reduce((a, f) => a + f.size_bytes, 0);
  const thumbs = [...files].sort((a, b) => Number(isVisual(b)) - Number(isVisual(a))).slice(0, 4);
  return (
    <div className="flex flex-col overflow-hidden rounded-xl bg-white/[0.04]">
      <button onClick={onOpen} className="group relative block aspect-video w-full overflow-hidden bg-white/5" title="Klasörü aç">
        {thumbs.length > 0 ? (
          <span className={`grid h-full w-full gap-0.5 ${thumbs.length > 1 ? 'grid-cols-2' : ''} ${thumbs.length > 2 ? 'grid-rows-2' : ''}`}>
            {thumbs.map((f) => (
              <FileThumb key={f.id} file={f} className="h-full min-h-0 w-full !rounded-none" />
            ))}
          </span>
        ) : (
          <span className="flex h-full items-center justify-center text-4xl">📁</span>
        )}
        <span className="absolute left-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-xs text-white">📁 Klasör</span>
        <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-semibold text-white opacity-0 transition group-hover:opacity-100">
          Klasörü aç
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-3 p-4 text-sm">
        <div className="min-w-0">
          <p className="truncate font-semibold text-paper" title={name}>{name}</p>
          <p className="text-xs text-white/40">
            {files.length} dosya · {formatBytes(bytes)}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onOpen} className="btn-noir-outline flex-1 !px-3 !py-2 text-xs">Aç</button>
          {zipUrl && files.length > 0 && (
            <DownloadLink zip href={zipUrl} name={name} size={bytes} className="btn-noir-outline flex-1 !px-3 !py-2 text-center text-xs" title="Klasörün tamamını tek ZIP olarak indir">
              İndir
            </DownloadLink>
          )}
        </div>
        {children && <div className="mt-auto space-y-2">{children}</div>}
      </div>
    </div>
  );
}

// Açılan klasör: içindeki dosyalar alt klasör başlıklarıyla; tıklayınca önizleme, oklarla gezinme.
export function FolderModal({
  name,
  files,
  zipUrl,
  onClose,
  renderFile,
}: {
  name: string;
  files: FolderFile[];
  zipUrl?: string;
  onClose: () => void;
  renderFile?: (file: FolderFile, open: () => void) => React.ReactNode;
}) {
  const [previewId, setPreviewId] = useState<number | null>(null);
  const collator = new Intl.Collator('tr', { numeric: true });
  const ordered = [...files].sort((a, b) => collator.compare(a.path, b.path) || collator.compare(a.name, b.name));
  const index = ordered.findIndex((f) => f.id === previewId);
  const paths = [...new Set(ordered.map((f) => f.path))];
  const bytes = files.reduce((a, f) => a + f.size_bytes, 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && previewId === null && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewId, onClose]);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={name}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <p className="truncate font-semibold text-paper">📁 {name}</p>
            <p className="text-xs text-white/40">
              {files.length} dosya · {formatBytes(bytes)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 text-sm">
            {zipUrl && files.length > 0 && <DownloadLink zip href={zipUrl} name={name} size={bytes} className="btn-noir !px-4 !py-2">Klasörü indir</DownloadLink>}
            <button onClick={onClose} className="btn-noir-outline !px-4 !py-2" aria-label="Kapat">✕</button>
          </div>
        </div>
        <div className="space-y-6 overflow-y-auto p-5">
          {files.length === 0 && <p className="p-10 text-center text-white/40">Bu klasör boş.</p>}
          {paths.map((path) => (
            <div key={path || '_'}>
              {path && <p className="mb-3 text-sm font-semibold text-white/70">📁 {path.split('/').join(' › ')}</p>}
              <div className={`grid gap-3 ${renderFile ? 'sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'}`}>
                {ordered
                  .filter((f) => f.path === path)
                  .map((f) => (
                    <div key={f.id}>
                      {renderFile ? renderFile(f, () => setPreviewId(f.id)) : <FileTile file={f} onOpen={() => setPreviewId(f.id)} />}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        <PanelFilePreview
          file={index >= 0 ? ordered[index] : null}
          onClose={() => setPreviewId(null)}
          position={`${index + 1} / ${ordered.length}`}
          onPrev={index > 0 ? () => setPreviewId(ordered[index - 1].id) : undefined}
          onNext={index >= 0 && index < ordered.length - 1 ? () => setPreviewId(ordered[index + 1].id) : undefined}
        />
      </div>
    </div>,
    document.body
  );
}

export function FileTile({ file, onOpen, extra }: { file: PanelFile; onOpen: () => void; extra?: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl bg-white/[0.04]">
      <button onClick={onOpen} className="block w-full" title="Önizle">
        <FileThumb file={file} className="aspect-video w-full !rounded-none" />
      </button>
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <span className="min-w-0">
          <span className="block truncate text-white/80" title={file.name}>{file.name}</span>
          <span className="text-white/30">
            {formatBytes(file.size_bytes)} · {new Date(file.created_at).toLocaleDateString('tr-TR')}
          </span>
        </span>
        <span className="flex shrink-0 gap-2">
          <DownloadLink href={file.download_url} name={file.name} size={file.size_bytes} className="text-white/60 hover:text-white">İndir</DownloadLink>
          {extra}
        </span>
      </div>
    </div>
  );
}
