'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ZipFile, crc32, crcCombine, zipLayout } from '@/lib/zipLayout';

// Büyük dosyalarda tek ve uzun bağlantı sık kopuyor (sunucu sınırı, Wi-Fi, Drive). Burada dosya
// 16 MB'lık parçalara bölünüp birkaç koldan indirilir ve doğrudan diske yazılır; kopan ya da
// takılan parça kaldığı bayttan yeniden istenir. Diske yazma izni yalnızca Chrome/Edge'de var;
// diğer tarayıcılar ve küçük dosyalar normal indirmeyi kullanır.
const PART = 16 * 1024 * 1024;
const PARALLEL = 6;
const MIN_SIZE = 50 * 1024 * 1024;
const STALL_MS = 30_000;
const MAX_FAILS = 12; // arada hiç veri gelmeden üst üste

type Writable = {
  write: (chunk: { type: 'write'; position: number; data: Uint8Array }) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
};
type FileHandle = { name: string; createWritable: () => Promise<Writable>; remove?: () => Promise<void> };
type Picker = (o: { suggestedName: string }) => Promise<FileHandle>;

const picker = () => (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;

export type DownloadItem = {
  key: string;
  name: string;
  size: number;
  got: number;
  speed: number; // bayt/sn
  status: 'running' | 'paused' | 'saving' | 'done' | 'error' | 'canceled';
  error?: string;
};

type Part = { file: number; url: string; from: number; size: number; at: number; got: number; buf?: Uint8Array; crc?: number };
type Job = {
  key: string;
  handle: FileHandle;
  out: Writable;
  parts: Part[];
  finish?: (crcs: number[]) => { at: number; data: Uint8Array }[];
  fileCount: number;
  got: number;
  ctl: AbortController;
  running: boolean;
};

type Ctx = {
  downloads: DownloadItem[];
  // true dönerse indirme burada başladı; false ise normal bağlantı kullanılmalı
  canHandle: (size: number) => boolean;
  start: (o: { name: string; size: number; url: string; zip?: boolean }) => void;
  pause: (key: string) => void;
  resume: (key: string) => void;
  cancel: (key: string) => void;
  clearFinished: () => void;
};

const DownloadContext = createContext<Ctx | null>(null);
export const isActiveDownload = (d: DownloadItem) => d.status === 'running' || d.status === 'paused' || d.status === 'saving';

class Fatal extends Error {}
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((r) => {
    const t = setTimeout(r, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), r()), { once: true });
  });

function split(url: string, size: number, at: number, file: number): Part[] {
  const parts: Part[] = [];
  for (let from = 0; from < size; from += PART) parts.push({ file, url, from, size: Math.min(PART, size - from), at: at + from, got: 0 });
  return parts;
}

// Parçayı indir; başarısız denemelerde alınan baytlar korunur.
async function fetchPart(p: Part, signal: AbortSignal, onBytes: (n: number) => void) {
  const buf = (p.buf ??= new Uint8Array(p.size));
  let fails = 0;
  while (p.got < p.size) {
    const attempt = new AbortController();
    const stop = () => attempt.abort();
    signal.addEventListener('abort', stop);
    let timer = setTimeout(stop, STALL_MS);
    try {
      signal.throwIfAborted();
      const res = await fetch(p.url, {
        headers: { Range: `bytes=${p.from + p.got}-${p.from + p.size - 1}` },
        signal: attempt.signal,
        cache: 'no-store',
      });
      if (res.status === 403) throw new Fatal('Bağlantının süresi dolmuş. Sayfayı yenileyip tekrar indirin.');
      if (res.status === 404) throw new Fatal('Dosya artık yok.');
      if (res.status !== 206 || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      while (p.got < p.size) {
        const { done, value } = await reader.read();
        if (done) throw new Error('erken bitti');
        clearTimeout(timer);
        timer = setTimeout(stop, STALL_MS);
        buf.set(value, p.got);
        p.got += value.length;
        fails = 0;
        onBytes(value.length);
      }
    } catch (err) {
      if (signal.aborted || err instanceof Fatal) throw err;
      if (++fails > MAX_FAILS) throw new Error('İnternet bağlantısı kurulamadı.');
      await sleep(Math.min(15_000, 500 * 2 ** fails), signal);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      attempt.abort();
    }
  }
  return buf;
}

export function DownloadProvider({ children }: { children: React.ReactNode }) {
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const patch = useCallback(
    (key: string, p: Partial<DownloadItem>) => setDownloads((l) => l.map((d) => (d.key === key ? { ...d, ...p } : d))),
    []
  );

  const run = useCallback(
    async (job: Job) => {
      if (job.running) return;
      job.running = true;
      job.ctl = new AbortController();
      const { signal } = job.ctl;
      patch(job.key, { status: 'running', error: undefined });
      let window5: [number, number][] = [[Date.now(), job.got]];
      const ticker = setInterval(() => {
        const now = Date.now();
        window5 = [...window5.filter(([t]) => now - t < 6000), [now, job.got]];
        const [t0, g0] = window5[0];
        patch(job.key, { got: job.got, speed: now > t0 ? ((job.got - g0) * 1000) / (now - t0) : 0 });
      }, 500);
      const todo = job.parts.filter((p) => p.crc === undefined);
      try {
        const worker = async () => {
          for (let p = todo.shift(); p && !signal.aborted; p = todo.shift()) {
            const buf = await fetchPart(p, signal, (n) => (job.got += n));
            await job.out.write({ type: 'write', position: p.at, data: buf });
            p.crc = job.finish ? crc32(buf) : 0;
            p.buf = undefined;
          }
        };
        const workers = Array.from({ length: PARALLEL }, worker);
        try {
          await Promise.all(workers);
        } catch (err) {
          job.ctl.abort();
          await Promise.allSettled(workers);
          throw err;
        }
        if (job.parts.some((p) => p.crc === undefined)) return; // duraklatıldı
        patch(job.key, { status: 'saving', got: job.got });
        if (job.finish) {
          const crcs = Array<number>(job.fileCount).fill(0);
          for (const p of job.parts) crcs[p.file] = crcCombine(crcs[p.file], p.crc!, p.size);
          for (const w of job.finish(crcs)) await job.out.write({ type: 'write', position: w.at, data: w.data });
        }
        await job.out.close();
        jobs.current.delete(job.key);
        patch(job.key, { status: 'done', got: job.got });
      } catch (err) {
        // Duraklatma/iptal kendi durumunu yazar; gerçek hatada "Devam et" kalan parçaları indirir.
        const e = err as Error;
        if (jobs.current.has(job.key) && e.name !== 'AbortError')
          patch(job.key, {
            status: 'error',
            error: e.name === 'QuotaExceededError' ? 'Diskte yeterli yer yok.' : e.message || 'İndirme durdu.',
          });
      } finally {
        clearInterval(ticker);
        job.running = false;
      }
    },
    [patch]
  );

  const canHandle = useCallback((size: number) => size >= MIN_SIZE && typeof picker() === 'function', []);

  const start = useCallback<Ctx['start']>(
    async ({ name, size, url, zip }) => {
      let handle: FileHandle;
      try {
        handle = await picker()!({ suggestedName: name });
      } catch (err) {
        // Kullanıcı kaydetme penceresini kapattı → hiçbir şey yapma; pencere açılamadıysa normal indir.
        if ((err as Error).name !== 'AbortError') window.location.href = url;
        return;
      }
      const key = `${Date.now()}-${Math.random()}`;
      setDownloads((l) => [...l, { key, name: handle.name, size, got: 0, speed: 0, status: 'running' }]);
      try {
        const out = await handle.createWritable();
        const job: Job = { key, handle, out, parts: [], fileCount: 1, got: 0, ctl: new AbortController(), running: false };
        jobs.current.set(key, job);
        if (zip) {
          const res = await fetch(`${url}&plan=1`, { cache: 'no-store' });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Klasör bilgisi alınamadı.');
          const { files } = (await res.json()) as { files: ZipFile[] };
          const layout = zipLayout(files);
          for (const e of layout.entries) await out.write({ type: 'write', position: e.offset, data: e.header });
          job.parts = layout.entries.flatMap((e, i) => split(e.url, e.size, e.dataAt, i));
          job.finish = layout.finish;
          job.fileCount = files.length;
          patch(key, { size: files.reduce((a, f) => a + f.size, 0) });
        } else {
          job.parts = split(url, size, 0, 0);
        }
        if (jobs.current.has(key)) run(job);
      } catch (err) {
        jobs.current.get(key)?.out.abort().catch(() => {});
        jobs.current.delete(key);
        handle.remove?.().catch(() => {});
        patch(key, { status: 'canceled', error: (err as Error).message });
      }
    },
    [patch, run]
  );

  const pause = useCallback(
    (key: string) => {
      jobs.current.get(key)?.ctl.abort();
      patch(key, { status: 'paused', speed: 0 });
    },
    [patch]
  );
  const resume = useCallback(
    async (key: string) => {
      const job = jobs.current.get(key);
      if (!job) return;
      while (job.running) await new Promise((r) => setTimeout(r, 50));
      if (jobs.current.has(key)) run(job);
    },
    [run]
  );
  const cancel = useCallback(
    async (key: string) => {
      const job = jobs.current.get(key);
      jobs.current.delete(key);
      patch(key, { status: 'canceled', error: 'İptal edildi', speed: 0 });
      if (!job) return;
      job.ctl.abort();
      while (job.running) await new Promise((r) => setTimeout(r, 50));
      await job.out.abort().catch(() => {});
      await job.handle.remove?.().catch(() => {});
    },
    [patch]
  );
  const clearFinished = useCallback(
    () => setDownloads((l) => l.filter((d) => isActiveDownload(d) || jobs.current.has(d.key))),
    []
  );

  const active = downloads.some((d) => isActiveDownload(d) || d.status === 'error');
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
    <DownloadContext.Provider value={{ downloads, canHandle, start, pause, resume, cancel, clearFinished }}>
      {children}
    </DownloadContext.Provider>
  );
}

export function useDownloads() {
  const ctx = useContext(DownloadContext);
  if (!ctx) throw new Error('useDownloads DownloadProvider içinde kullanılmalı');
  return ctx;
}

// "İndir" bağlantısı: büyük dosyada parçalı indirici, aksi halde tarayıcının normal indirmesi.
export function DownloadLink({
  href,
  name,
  size,
  zip,
  ...rest
}: { href: string; name: string; size: number; zip?: boolean } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const { canHandle, start } = useDownloads();
  return (
    <a
      {...rest}
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || !canHandle(size)) return;
        e.preventDefault();
        start({ name: zip ? `${name}.zip` : name, size, url: href, zip });
      }}
    />
  );
}
