'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';

type Req = { id: number; user_id: number; note: string; created_at: string; name: string; email: string };

const SEEN_KEY = 'pm_seen_panel_requests';
const POLL_MS = 30_000;
export const PANEL_REQUESTS_EVENT = 'pm:panel-requests';

const readSeen = (): number[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
  } catch {
    return [];
  }
};

// Yalnızca yöneticilerde çalışır: bekleyen yükleme izni isteklerini 30 sn'de bir kontrol eder,
// görülmemiş olanları sağ altta bildirim olarak gösterir.
export default function AdminNotifier() {
  const { user, token } = useAuth();
  const router = useRouter();
  const [toasts, setToasts] = useState<Req[]>([]);
  const lastIds = useRef<string>('');
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const markSeen = useCallback((ids: number[]) => {
    const seen = new Set(readSeen());
    ids.forEach((id) => seen.add(id));
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500)));
    setToasts((list) => list.filter((t) => !ids.includes(t.id)));
  }, []);

  const check = useCallback(async () => {
    if (!token || document.visibilityState !== 'visible') return;
    const d = await apiFetch<{ requests: Req[] }>('/api/panel-admin/requests', { token }).catch(() => null);
    if (!d) return;
    const ids = d.requests.map((r) => r.id).join(',');
    if (lastIds.current && ids !== lastIds.current) window.dispatchEvent(new Event(PANEL_REQUESTS_EVENT));
    lastIds.current = ids;
    const seen = new Set(readSeen());
    setToasts(d.requests.filter((r) => !seen.has(r.id)));
  }, [token]);

  useEffect(() => {
    if (!isAdmin) {
      setToasts([]);
      return;
    }
    check();
    const timer = setInterval(check, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(PANEL_REQUESTS_EVENT + ':refresh', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(PANEL_REQUESTS_EVENT + ':refresh', check);
    };
  }, [isAdmin, check]);

  if (!isAdmin || toasts.length === 0) return null;
  const shown = toasts.slice(0, 3);

  return (
    <div className="fixed bottom-5 right-5 z-[90] flex w-[min(360px,calc(100vw-2.5rem))] flex-col gap-3">
      {shown.map((r) => (
        <div key={r.id} className="card border-accent-500/40 p-4 text-sm shadow-2xl shadow-black/60">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-500">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent-500" />
                Yeni yükleme izni isteği
              </p>
              <p className="mt-1.5 truncate font-semibold text-paper">{r.name}</p>
              <p className="truncate text-white/50">{r.email}</p>
              {r.note && <p className="mt-1 line-clamp-2 text-white/70">“{r.note}”</p>}
            </div>
            <button onClick={() => markSeen([r.id])} className="text-white/40 hover:text-white" aria-label="Kapat">✕</button>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => {
                markSeen([r.id]);
                router.push('/yonetim?tab=panel');
              }}
              className="btn-noir flex-1 !py-2"
            >
              İncele
            </button>
            <button onClick={() => markSeen([r.id])} className="btn-noir-outline !px-4 !py-2">Sonra</button>
          </div>
        </div>
      ))}
      {toasts.length > shown.length && (
        <button onClick={() => router.push('/yonetim?tab=panel')} className="self-end text-xs text-white/60 hover:text-white">
          +{toasts.length - shown.length} istek daha
        </button>
      )}
    </div>
  );
}
