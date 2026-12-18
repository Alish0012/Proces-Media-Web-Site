'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { SkippedUpload, UploadTask, uploadDelivery, uploadToPanel } from '@/lib/panelUpload';

// Yüklemeler sayfa bileşenlerinde değil burada (tüm sitenin üstünde) yaşar; böylece
// kullanıcı başka sayfaya geçse de yükleme sürer ve köşedeki kutudan izlenir.
// Bir iş (job) ya tek dosyadır ya da bir klasörün tamamıdır: klasör listede tek satır,
// tek ilerleme çubuğu ve tek duraklat/iptal düğmesiyle görünür.
export type UploadTarget =
  | { kind: 'panel'; folderId: number | null; label: string }
  | { kind: 'delivery'; userId: number; label: string; dirs?: string[] };

export type UploadPart = { file: File; target: UploadTarget };

export type UploadItem = {
  key: string;
  name: string;
  size: number;
  sent: number;
  status: 'queued' | 'uploading' | 'paused' | 'done' | 'error' | 'canceled';
  error?: string;
  target: UploadTarget;
  // Klasör yüklemelerinde dosya sayısı ve biten dosya sayısı
  folder?: { total: number; done: number };
  canRetry?: boolean;
};

type Job = {
  key: string;
  name: string;
  isFolder: boolean;
  target: UploadTarget;
  parts: UploadPart[];
  gate: UploadTask; // işin tamamını duraklatır / iptal eder
  tasks: Set<UploadTask>; // o an yüklenen dosyalar
  finished: Set<UploadPart>;
};

type Ctx = {
  uploads: UploadItem[];
  enqueue: (files: File[], target: UploadTarget) => void;
  enqueueFolder: (name: string, parts: UploadPart[], target: UploadTarget) => void;
  pause: (key: string) => void;
  resume: (key: string) => void;
  cancel: (key: string) => void;
  retry: (key: string) => void;
  clearFinished: () => void;
};

const UploadContext = createContext<Ctx | null>(null);
export const UPLOAD_DONE_EVENT = 'pm:upload-done';

// Klasördeki dosyalar aynı anda bu kadar koldan yüklenir (küçük dosyalarda belirgin hız kazandırır).
const FOLDER_PARALLEL = 4;

export const isActiveUpload = (u: UploadItem) =>
  u.status === 'queued' || u.status === 'uploading' || u.status === 'paused';

const newKey = () => `${Date.now()}-${Math.random()}`;
const sizeOf = (parts: UploadPart[]) => parts.reduce((a, p) => a + p.file.size, 0);

export function UploadProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const queue = useRef<Job[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const running = useRef(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const patch = useCallback(
    (key: string, p: Partial<UploadItem>) => setUploads((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u))),
    []
  );

  const runJob = useCallback(
    async (job: Job) => {
      const todo = job.parts.filter((p) => !job.finished.has(p));
      const live = new Map<UploadPart, number>();
      const base = () => sizeOf([...job.finished]);
      const report = () => patch(job.key, { sent: base() + [...live.values()].reduce((a, b) => a + b, 0) });
      const failed: string[] = [];
      let skipped = 0;
      // Klasörde tekrar yüklenen dosyalar için tek soru sorulur, yanıt hepsine uygulanır.
      let answer: boolean | null = null;

      const worker = async () => {
        for (;;) {
          await job.gate.waitIfPaused();
          if (job.gate.canceled) return;
          const part = todo.shift();
          if (!part) return;
          const t = tokenRef.current;
          if (!t) {
            failed.push('Oturum kapandı.');
            continue;
          }
          const task = new UploadTask();
          job.tasks.add(task);
          const opts = {
            task,
            onProgress: (sent: number) => {
              live.set(part, sent);
              report();
            },
            onDuplicate: (message: string) => {
              if (!job.isFolder) return window.confirm(`${message}\n\nYine de tekrar yüklensin mi?`);
              if (answer === null)
                answer = window.confirm(
                  `"${job.name}" klasöründeki bazı dosyaları daha önce yüklediniz.\n\nTamam: yine de hepsini yükle\nİptal: yüklü olanları atla, sadece yenileri yükle`
                );
              return answer;
            },
          };
          try {
            if (part.target.kind === 'panel') await uploadToPanel(part.file, part.target.folderId, t, opts);
            else await uploadDelivery(part.file, part.target.userId, t, opts, part.target.dirs);
            job.finished.add(part);
          } catch (err) {
            if (err instanceof SkippedUpload) {
              skipped++;
              job.finished.add(part);
            } else if (!job.gate.canceled) {
              failed.push(err instanceof ApiError ? err.message : (err as Error).message);
            }
          } finally {
            live.delete(part);
            job.tasks.delete(task);
            if (job.isFolder) patch(job.key, { folder: { total: job.parts.length, done: job.finished.size } });
            report();
          }
        }
      };
      await Promise.all(Array.from({ length: job.isFolder ? FOLDER_PARALLEL : 1 }, worker));

      if (job.gate.canceled) {
        jobs.current.delete(job.key);
        patch(job.key, { status: 'canceled', error: 'İptal edildi' });
      } else if (failed.length) {
        patch(job.key, {
          status: 'error',
          error: job.isFolder ? `${failed.length} dosya yüklenemedi: ${failed[0]}` : failed[0],
          canRetry: true,
        });
      } else {
        jobs.current.delete(job.key);
        // Klasör teslimi bitti: müşteriye tek e-posta gider.
        if (job.isFolder && job.target.kind === 'delivery' && skipped < job.parts.length) {
          await apiFetch(`/api/panel-admin/clients/${job.target.userId}/deliveries/notify`, {
            method: 'POST',
            token: tokenRef.current,
            body: { name: job.name, count: job.parts.length - skipped },
          }).catch(() => {});
        }
        patch(job.key, {
          status: 'done',
          sent: sizeOf(job.parts),
          error: skipped ? (job.isFolder ? `${skipped} dosya zaten yüklüydü` : 'Daha önce yüklendiği için atlandı.') : undefined,
        });
      }
      window.dispatchEvent(new CustomEvent(UPLOAD_DONE_EVENT, { detail: job.target }));
    },
    [patch]
  );

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    // İşler sırayla: hepsi aynı anda bağlantıyı paylaşmasın.
    while (queue.current.length) {
      const job = queue.current.shift()!;
      if (job.gate.canceled) continue;
      patch(job.key, { status: job.gate.paused ? 'paused' : 'uploading' });
      await runJob(job);
    }
    running.current = false;
  }, [patch, runJob]);

  const add = useCallback(
    (list: Job[]) => {
      for (const job of list) jobs.current.set(job.key, job);
      queue.current.push(...list);
      setUploads((l) => [
        ...l,
        ...list.map((job) => ({
          key: job.key,
          name: job.name,
          size: sizeOf(job.parts),
          sent: 0,
          status: 'queued' as const,
          target: job.target,
          ...(job.isFolder ? { folder: { total: job.parts.length, done: 0 } } : {}),
        })),
      ]);
      run();
    },
    [run]
  );

  const makeJob = (name: string, parts: UploadPart[], target: UploadTarget, isFolder: boolean): Job => ({
    key: newKey(),
    name,
    isFolder,
    target,
    parts,
    gate: new UploadTask(),
    tasks: new Set(),
    finished: new Set(),
  });

  const enqueue = useCallback(
    (files: File[], target: UploadTarget) => add(files.map((file) => makeJob(file.name, [{ file, target }], target, false))),
    [add]
  );
  const enqueueFolder = useCallback(
    (name: string, parts: UploadPart[], target: UploadTarget) => add([makeJob(name, parts, target, true)]),
    [add]
  );

  const pause = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      if (!job) return;
      job.gate.pause();
      job.tasks.forEach((t) => t.pause());
      patch(key, { status: 'paused' });
    },
    [patch]
  );
  const resume = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      if (!job) return;
      job.gate.resume();
      job.tasks.forEach((t) => t.resume());
      // Sırada bekleyen (henüz başlamamış) yükleme ise yine "sırada" görünsün.
      patch(key, { status: queue.current.includes(job) ? 'queued' : 'uploading' });
    },
    [patch]
  );
  const cancel = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      if (job) {
        job.gate.cancel();
        job.tasks.forEach((t) => t.cancel());
        queue.current = queue.current.filter((j) => j !== job);
      }
      patch(key, { status: 'canceled', error: 'İptal edildi' });
    },
    [patch]
  );
  // Yüklenemeyen dosyaları tekrar dene; bitenler yeniden yüklenmez.
  const retry = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      if (!job || queue.current.includes(job)) return;
      patch(key, { status: 'queued', error: undefined, canRetry: false });
      queue.current.push(job);
      run();
    },
    [patch, run]
  );
  const clearFinished = useCallback(() => setUploads((l) => l.filter(isActiveUpload)), []);

  // Yükleme sürerken sayfa kapatılır/yenilenirse uyar (site içi geçişlerde yükleme zaten sürer).
  const active = uploads.some(isActiveUpload);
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
    <UploadContext.Provider value={{ uploads, enqueue, enqueueFolder, pause, resume, cancel, retry, clearFinished }}>
      {children}
    </UploadContext.Provider>
  );
}

export function useUploads() {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error('useUploads UploadProvider içinde kullanılmalı');
  return ctx;
}
