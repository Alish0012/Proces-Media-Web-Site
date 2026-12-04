'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';

type Req = { id: number; user_id: number; note: string; created_at: string; name: string; email: string };
type Review = {
  id: number;
  file_name: string;
  review_status: 'approved' | 'revision';
  review_note: string | null;
  reviewed_at: string;
  user_id: number;
  name: string;
  email: string;
};
type Toast = {
  key: string;
  kind: 'request' | 'approved' | 'revision';
  title: string;
  name: string;
  email: string;
  text: string | null;
  href: string;
};

const SEEN_KEY = 'pm_seen_panel_notifications';
const POLL_MS = 30_000;
export const PANEL_REQUESTS_EVENT = 'pm:panel-requests';

const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
  } catch {
    return [];
  }
};

// Yalnızca yöneticilerde çalışır: bekleyen yükleme izni isteklerini ve müşterilerin teslim
// onay / düzeltme yanıtlarını 30 sn'de bir kontrol eder, görülmemişleri sağ altta gösterir.
export default function AdminNotifier() {
  const { user, token } = useAuth();
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastIds = useRef<string>('');
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const markSeen = useCallback((keys: string[]) => {
    const seen = new Set(readSeen());
    keys.forEach((k) => seen.add(k));
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500)));
    setToasts((list) => list.filter((t) => !keys.includes(t.key)));
  }, []);

  const check = useCallback(async () => {
    if (!token || document.visibilityState !== 'visible') return;
    const d = await apiFetch<{ requests: Req[]; reviews: Review[] }>('/api/panel-admin/notifications', { token }).catch(
      () => null
    );
    if (!d) return;
    const ids = [...d.requests.map((r) => `r${r.id}`), ...d.reviews.map((v) => `v${v.id}-${v.reviewed_at}`)].join(',');
    if (lastIds.current && ids !== lastIds.current) window.dispatchEvent(new Event(PANEL_REQUESTS_EVENT));
    lastIds.current = ids;
    const seen = new Set(readSeen());
    const all: Toast[] = [
      ...d.requests.map((r) => ({
        key: `r${r.id}`,
        kind: 'request' as const,
        title: 'Yeni yükleme izni isteği',
        name: r.name,
        email: r.email,
        text: r.note ? `“${r.note}”` : null,
        href: '/yonetim?tab=panel',
      })),
      ...d.reviews.map((v) => ({
        key: `v${v.id}-${v.reviewed_at}`,
        kind: v.review_status,
        title: v.review_status === 'approved' ? 'Teslim onaylandı' : 'Düzeltme talebi',
        name: v.name,
        email: v.email,
        text: v.review_status === 'approved' ? v.file_name : `${v.file_name}: “${v.review_note || ''}”`,
        href: '/panel',
      })),
    ];
    setToasts(all.filter((t) => !seen.has(t.key)));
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
  const color = (k: Toast['kind']) => (k === 'approved' ? 'text-green-400' : k === 'revision' ? 'text-yellow-300' : 'text-accent-500');
  const dot = (k: Toast['kind']) => (k === 'approved' ? 'bg-green-400' : k === 'revision' ? 'bg-yellow-300' : 'bg-accent-500');

  return (
    <div className="fixed bottom-5 right-5 z-[90] flex w-[min(360px,calc(100vw-2.5rem))] flex-col gap-3">
      {shown.map((t) => (
        <div key={t.key} className="card border-accent-500/40 p-4 text-sm shadow-2xl shadow-black/60">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${color(t.kind)}`}>
                <span className={`h-2 w-2 animate-pulse rounded-full ${dot(t.kind)}`} />
                {t.title}
              </p>
              <p className="mt-1.5 truncate font-semibold text-paper">{t.name}</p>
              <p className="truncate text-white/50">{t.email}</p>
              {t.text && <p className="mt-1 line-clamp-3 text-white/70">{t.text}</p>}
            </div>
            <button onClick={() => markSeen([t.key])} className="text-white/40 hover:text-white" aria-label="Kapat">✕</button>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => {
                markSeen([t.key]);
                router.push(t.href);
              }}
              className="btn-noir flex-1 !py-2"
            >
              İncele
            </button>
            <button onClick={() => markSeen([t.key])} className="btn-noir-outline !px-4 !py-2">Sonra</button>
          </div>
        </div>
      ))}
      {toasts.length > shown.length && (
        <button onClick={() => markSeen(toasts.map((t) => t.key))} className="self-end text-xs text-white/60 hover:text-white">
          +{toasts.length - shown.length} bildirim daha · tümünü kapat
        </button>
      )}
    </div>
  );
}
