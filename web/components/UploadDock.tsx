'use client';

import { useState } from 'react';
import { formatBytes } from '@/lib/panelUpload';
import { UploadItem, isActiveUpload, useUploads } from '@/lib/upload-context';

const statusText = (u: UploadItem) => {
  const pct = u.size ? Math.floor((u.sent / u.size) * 100) : 0;
  switch (u.status) {
    case 'queued':
      return 'Sırada';
    case 'uploading':
      return `%${pct}`;
    case 'paused':
      return `Duraklatıldı · %${pct}`;
    case 'done':
      return u.error || 'Tamamlandı';
    default:
      return u.error || 'Hata';
  }
};

// Sol altta sabit yükleme kutusu: hangi sayfada olunursa olsun yüklemeler buradan izlenir,
// duraklatılır, devam ettirilir veya iptal edilir.
export default function UploadDock() {
  const { uploads, pause, resume, cancel, retry, clearFinished } = useUploads();
  const [collapsed, setCollapsed] = useState(false);
  if (uploads.length === 0) return null;

  const active = uploads.filter(isActiveUpload);
  const total = active.reduce((a, u) => a + u.size, 0);
  const sent = active.reduce((a, u) => a + u.sent, 0);

  return (
    <div className="fixed bottom-5 left-5 z-[89] w-[min(380px,calc(100vw-2.5rem))] overflow-hidden rounded-2xl border border-white/10 bg-surface-card shadow-2xl shadow-black/60">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-sm">
        <button onClick={() => setCollapsed((v) => !v)} className="min-w-0 text-left">
          <p className="font-semibold text-paper">
            {active.length
              ? active.length === 1 && active[0].folder
                ? 'Klasör yükleniyor'
                : `${active.length} yükleme sürüyor`
              : uploads.some((u) => u.status === 'error')
                ? 'Yüklenemeyen dosyalar var'
                : 'Yüklemeler tamamlandı'}
          </p>
          {active.length > 0 && (
            <p className="text-xs text-white/50">
              {formatBytes(sent)} / {formatBytes(total)}
            </p>
          )}
        </button>
        <div className="flex shrink-0 items-center gap-3 text-xs">
          {uploads.length > active.length && (
            <button onClick={clearFinished} className="text-white/50 hover:text-white">Temizle</button>
          )}
          <button onClick={() => setCollapsed((v) => !v)} className="text-white/60 hover:text-white" aria-label="Küçült">
            {collapsed ? '▴' : '▾'}
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="max-h-72 space-y-3 overflow-y-auto px-4 py-3">
          {uploads.map((u) => {
            const pct = u.size ? (u.sent / u.size) * 100 : 0;
            const live = isActiveUpload(u);
            return (
              <div key={u.key} className="text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-white/85">{u.folder ? `📁 ${u.name}` : u.name}</span>
                    <span className="block truncate text-white/35">
                      {u.folder && `${u.folder.done}/${u.folder.total} dosya · `}
                      {formatBytes(u.size)} · {u.target.label}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span
                      className={
                        u.status === 'done'
                          ? 'text-green-400'
                          : u.status === 'error' || u.status === 'canceled'
                            ? 'text-red-400'
                            : 'text-white/50'
                      }
                    >
                      {statusText(u)}
                    </span>
                    {u.status === 'uploading' && (
                      <button onClick={() => pause(u.key)} className="rounded-full border border-white/15 px-2 py-0.5 text-white/70 hover:text-white" title="Duraklat">
                        ❚❚
                      </button>
                    )}
                    {u.status === 'paused' && (
                      <button onClick={() => resume(u.key)} className="rounded-full border border-accent-500/60 px-2 py-0.5 text-accent-400 hover:text-white" title="Devam et">
                        ▶
                      </button>
                    )}
                    {u.canRetry && (
                      <button onClick={() => retry(u.key)} className="rounded-full border border-accent-500/60 px-2 py-0.5 text-accent-400 hover:text-white">
                        Tekrar dene
                      </button>
                    )}
                    {live && (
                      <button onClick={() => cancel(u.key)} className="text-white/40 hover:text-red-400" title="İptal">
                        ✕
                      </button>
                    )}
                  </span>
                </div>
                {live && (
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all ${u.status === 'paused' ? 'bg-yellow-400/70' : 'bg-accent-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
