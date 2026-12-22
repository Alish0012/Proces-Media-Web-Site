'use client';

import { DownloadItem, isActiveDownload, useDownloads } from '@/lib/download-context';
import { formatBytes } from '@/lib/panelUpload';

function remaining(d: DownloadItem) {
  if (d.status !== 'running' || d.speed < 1024) return '';
  const s = (d.size - d.got) / d.speed;
  return s < 60 ? ' · 1 dk altı' : s < 3600 ? ` · ${Math.ceil(s / 60)} dk kaldı` : ` · ${Math.floor(s / 3600)} sa ${Math.ceil((s % 3600) / 60)} dk kaldı`;
}

const label = (d: DownloadItem) => {
  const pct = `%${d.size ? Math.floor((d.got / d.size) * 100) : 0}`;
  if (d.status === 'running') return pct;
  if (d.status === 'paused') return `Duraklatıldı · ${pct}`;
  if (d.status === 'saving') return 'Kaydediliyor...';
  if (d.status === 'done') return 'İndirildi';
  return d.status === 'canceled' ? 'İptal' : 'Durdu';
};

// Büyük indirmeler: ilerleme, hız, duraklat / devam / iptal
export default function DownloadDock() {
  const { downloads, pause, resume, cancel, clearFinished } = useDownloads();
  if (!downloads.length) return null;
  const active = downloads.filter(isActiveDownload).length;
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-surface-card shadow-2xl shadow-black/60">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-sm">
        <div>
          <p className="font-semibold text-paper">{active ? `${active} indirme sürüyor` : 'İndirmeler'}</p>
          {active > 0 && <p className="text-xs text-white/50">Bitene kadar bu sekmeyi kapatmayın</p>}
        </div>
        {downloads.some((d) => d.status === 'done' || d.status === 'canceled') && (
          <button onClick={clearFinished} className="text-xs text-white/50 hover:text-white">Temizle</button>
        )}
      </div>
      <div className="max-h-60 space-y-3 overflow-y-auto px-4 py-3">
        {downloads.map((d) => (
          <div key={d.key} className="text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-white/85">⬇ {d.name}</span>
                <span className="block truncate text-white/35">
                  {formatBytes(d.got)} / {formatBytes(d.size)}
                  {d.status === 'running' && d.speed > 0 && ` · ${formatBytes(Math.round(d.speed))}/sn`}
                  {remaining(d)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className={d.status === 'done' ? 'text-green-400' : d.status === 'error' || d.status === 'canceled' ? 'text-red-400' : 'text-white/50'}>
                  {label(d)}
                </span>
                {d.status === 'running' && (
                  <button onClick={() => pause(d.key)} title="İndirmeyi duraklat" className="rounded-full border border-white/15 px-2 py-0.5 text-white/70 hover:text-white">❚❚</button>
                )}
                {(d.status === 'paused' || d.status === 'error') && (
                  <button onClick={() => resume(d.key)} title="İndirmeye devam et" className="rounded-full border border-accent-500/60 px-2 py-0.5 text-accent-400 hover:text-white">
                    {d.status === 'error' ? 'Devam et' : '▶'}
                  </button>
                )}
                {(d.status === 'running' || d.status === 'paused' || d.status === 'error') && (
                  <button onClick={() => cancel(d.key)} title="İndirmeyi iptal et" className="text-white/40 hover:text-red-400">✕</button>
                )}
              </span>
            </div>
            {d.error && d.status !== 'done' && <p className="mt-1 text-red-400">{d.error}</p>}
            {(isActiveDownload(d) || d.status === 'error') && (
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-all ${d.status === 'running' || d.status === 'saving' ? 'bg-accent-500' : 'bg-yellow-400/70'}`}
                  style={{ width: `${d.size ? (d.got / d.size) * 100 : 0}%` }}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
