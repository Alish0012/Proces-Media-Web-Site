'use client';

import { useEffect, useState } from 'react';
import { DownloadLink } from '@/lib/download-context';
import { formatBytes } from '@/lib/panelUpload';

export type PanelFile = {
  id: number;
  name: string;
  size_bytes: number;
  mime_type: string;
  created_at: string;
  url: string;
  download_url: string;
  thumb_url: string;
};

const kind = (mime: string) =>
  mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'audio' : 'other';

const icon = (mime: string) => ({ video: '🎬', image: '🖼️', audio: '🎵', other: '📄' })[kind(mime)];

// Küçük resim: Drive üretebildiyse gösterilir, yoksa türüne göre simge.
export function FileThumb({ file, className = 'h-12 w-16' }: { file: PanelFile; className?: string }) {
  const [failed, setFailed] = useState(false);
  const k = kind(file.mime_type);
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/5 ${className}`}>
      {!failed && (k === 'image' || k === 'video') ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.thumb_url} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <span className="text-xl">{icon(file.mime_type)}</span>
      )}
      {k === 'video' && !failed && (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-white drop-shadow">▶</span>
      )}
    </span>
  );
}

// Tam ekran önizleme: görsel, video, ses oynatılır; diğer türler için indirme.
export default function PanelFilePreview({
  file,
  onClose,
  onPrev,
  onNext,
  position,
}: {
  file: PanelFile | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  position?: string;
}) {
  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // Oynatıcı odaktayken oklar videoyu sarar; dosya değiştirmesin.
      if (e.target instanceof HTMLMediaElement) return;
      if (e.key === 'ArrowLeft') onPrev?.();
      if (e.key === 'ArrowRight') onNext?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, onClose, onPrev, onNext]);

  if (!file) return null;
  const k = kind(file.mime_type);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-5xl flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-4 text-sm">
          <p className="min-w-0 truncate text-paper">
            {file.name} <span className="text-white/40">· {formatBytes(file.size_bytes)}</span>
          </p>
          <div className="flex shrink-0 items-center gap-3">
            {(onPrev || onNext) && (
              <span className="flex items-center gap-2 text-white/60">
                <button onClick={onPrev} disabled={!onPrev} className="btn-noir-outline !px-3 !py-2 disabled:opacity-30" aria-label="Önceki">‹</button>
                <span className="hidden text-xs sm:inline">{position}</span>
                <button onClick={onNext} disabled={!onNext} className="btn-noir-outline !px-3 !py-2 disabled:opacity-30" aria-label="Sonraki">›</button>
              </span>
            )}
            <DownloadLink href={file.download_url} name={file.name} size={file.size_bytes} className="btn-noir !px-5 !py-2">İndir</DownloadLink>
            <button onClick={onClose} className="btn-noir-outline !px-4 !py-2" aria-label="Kapat">✕</button>
          </div>
        </div>
        <div className="flex min-h-[200px] items-center justify-center overflow-hidden rounded-2xl bg-black">
          {k === 'image' && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={file.url} alt={file.name} className="max-h-[78vh] w-auto object-contain" />
          )}
          {k === 'video' && (
            <video src={file.url} controls autoPlay playsInline className="max-h-[78vh] w-full" />
          )}
          {k === 'audio' && <audio src={file.url} controls autoPlay className="w-full p-6" />}
          {k === 'other' && (
            <p className="p-12 text-center text-white/60">
              Bu dosya türü tarayıcıda önizlenemiyor. <br />
              <DownloadLink href={file.download_url} name={file.name} size={file.size_bytes} className="text-paper underline underline-offset-4">İndirerek açabilirsiniz.</DownloadLink>
            </p>
          )}
        </div>
        {k === 'video' && (
          <p className="text-xs text-white/40">
            Video oynamazsa (ör. bazı .mov / ham kamera dosyaları) indirip bilgisayarınızda açın.
          </p>
        )}
      </div>
    </div>
  );
}
