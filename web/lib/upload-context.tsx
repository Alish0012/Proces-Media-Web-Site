'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';
import { UploadTask, uploadDelivery, uploadToPanel } from '@/lib/panelUpload';

// Yüklemeler sayfa bileşenlerinde değil burada (tüm sitenin üstünde) yaşar; böylece
// kullanıcı başka sayfaya geçse de yükleme sürer ve köşedeki kutudan izlenir.
export type UploadTarget =
  | { kind: 'panel'; folderId: number | null; label: string }
  | { kind: 'delivery'; userId: number; label: string; groupName?: string | null };

export type UploadItem = {
  key: string;
  name: string;
  size: number;
  sent: number;
  status: 'queued' | 'uploading' | 'paused' | 'done' | 'error' | 'canceled';
  error?: string;
  target: UploadTarget;
};

type Ctx = {
  uploads: UploadItem[];
  enqueue: (files: File[], target: UploadTarget) => void;
  pause: (key: string) => void;
  resume: (key: string) => void;
  cancel: (key: string) => void;
  clearFinished: () => void;
};

const UploadContext = createContext<Ctx | null>(null);
export const UPLOAD_DONE_EVENT = 'pm:upload-done';

export function UploadProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const queue = useRef<{ key: string; file: File; target: UploadTarget; task: UploadTask }[]>([]);
  const tasks = useRef(new Map<string, UploadTask>());
  const running = useRef(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const patch = useCallback(
    (key: string, p: Partial<UploadItem>) => setUploads((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u))),
    []
  );

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    // Sırayla yükle: hepsi aynı anda bağlantıyı paylaşmasın.
    while (queue.current.length) {
      const job = queue.current.shift()!;
      const t = tokenRef.current;
      if (job.task.canceled) continue;
      if (!t) {
        patch(job.key, { status: 'error', error: 'Oturum kapandı.' });
        continue;
      }
      patch(job.key, { status: job.task.paused ? 'paused' : 'uploading' });
      const opts = {
        task: job.task,
        onProgress: (sent: number) => patch(job.key, { sent }),
        onDuplicate: (message: string) => window.confirm(`${message}\n\nYine de tekrar yüklensin mi?`),
      };
      try {
        if (job.target.kind === 'panel') await uploadToPanel(job.file, job.target.folderId, t, opts);
        else await uploadDelivery(job.file, job.target.userId, t, opts, job.target.groupName);
        patch(job.key, { status: 'done', sent: job.file.size });
        window.dispatchEvent(new CustomEvent(UPLOAD_DONE_EVENT, { detail: job.target }));
      } catch (err) {
        const canceled = (err as Error).name === 'AbortError';
        patch(job.key, {
          status: canceled ? 'canceled' : 'error',
          error: canceled ? 'İptal edildi' : err instanceof ApiError ? err.message : (err as Error).message,
        });
      } finally {
        tasks.current.delete(job.key);
      }
    }
    running.current = false;
  }, [patch]);

  const enqueue = useCallback(
    (files: File[], target: UploadTarget) => {
      const items: UploadItem[] = [];
      for (const file of files) {
        const key = `${Date.now()}-${Math.random()}`;
        const task = new UploadTask();
        tasks.current.set(key, task);
        queue.current.push({ key, file, target, task });
        items.push({ key, name: file.name, size: file.size, sent: 0, status: 'queued', target });
      }
      setUploads((l) => [...l, ...items]);
      run();
    },
    [run]
  );

  const pause = useCallback(
    (key: string) => {
      tasks.current.get(key)?.pause();
      patch(key, { status: 'paused' });
    },
    [patch]
  );
  const resume = useCallback(
    (key: string) => {
      const task = tasks.current.get(key);
      if (!task) return;
      task.resume();
      // Sırada bekleyen (henüz başlamamış) yükleme ise yine "sırada" görünsün.
      const waiting = queue.current.some((j) => j.key === key);
      patch(key, { status: waiting ? 'queued' : 'uploading' });
    },
    [patch]
  );
  const cancel = useCallback(
    (key: string) => {
      tasks.current.get(key)?.cancel();
      queue.current = queue.current.filter((j) => j.key !== key);
      patch(key, { status: 'canceled', error: 'İptal edildi' });
    },
    [patch]
  );
  const clearFinished = useCallback(
    () => setUploads((l) => l.filter((u) => u.status === 'queued' || u.status === 'uploading' || u.status === 'paused')),
    []
  );

  // Yükleme sürerken sayfa kapatılır/yenilenirse uyar (site içi geçişlerde yükleme zaten sürer).
  const active = uploads.some((u) => u.status === 'queued' || u.status === 'uploading' || u.status === 'paused');
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);

  return (
    <UploadContext.Provider value={{ uploads, enqueue, pause, resume, cancel, clearFinished }}>
      {children}
    </UploadContext.Provider>
  );
}

export function useUploads() {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error('useUploads UploadProvider içinde kullanılmalı');
  return ctx;
}
