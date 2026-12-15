import { apiFetch, ApiError } from './api';

// Dosya tarayıcıdan doğrudan Google Drive'a parça parça (resumable) yüklenir; bizim
// sunucumuz yalnızca yükleme oturumunu açar ve bitince sonucu doğrular. Bağlantı koparsa
// Drive'a "nerede kalmıştık?" diye sorulup aynı yerden devam edilir.
const CHUNK = 16 * 1024 * 1024; // 256 KiB'nin katı olmalı (Drive kuralı)
const MAX_RETRIES = 8;

type PutResult = { status: number; range: string | null; body: string };

// Bir yüklemenin kumandası: duraklat / devam et / iptal. Duraklatınca o anki parça
// yarıda kesilir; devam edince Drive'a nerede kalındığı sorulup oradan sürdürülür.
export class UploadTask {
  paused = false;
  canceled = false;
  private abortCurrent: (() => void) | null = null;
  private waiters: (() => void)[] = [];

  pause() {
    if (this.paused || this.canceled) return;
    this.paused = true;
    this.abortCurrent?.();
  }
  resume() {
    this.paused = false;
    this.waiters.splice(0).forEach((r) => r());
  }
  cancel() {
    this.canceled = true;
    this.abortCurrent?.();
    this.resume();
  }
  setAbort(fn: (() => void) | null) {
    this.abortCurrent = fn;
  }
  waitIfPaused() {
    return this.paused ? new Promise<void>((r) => this.waiters.push(r)) : Promise.resolve();
  }
}

const canceledError = () => new DOMException('İptal edildi', 'AbortError');

function put(url: string, body: Blob | null, range: string, task: UploadTask, onProgress?: (loaded: number) => void) {
  return new Promise<PutResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Range', range);
    if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => resolve({ status: xhr.status, range: xhr.getResponseHeader('Range'), body: xhr.responseText });
    xhr.onerror = () => reject(new Error('network'));
    xhr.onabort = () => reject(task.canceled ? canceledError() : new Error('paused'));
    task.setAbort(() => xhr.abort());
    xhr.send(body);
  }).finally(() => task.setAbort(null));
}

// "bytes=0-1234" → sıradaki bayt (1235)
const nextFromRange = (range: string | null) => {
  const m = range && /bytes=0-(\d+)/.exec(range);
  return m ? Number(m[1]) + 1 : null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Common = {
  task: UploadTask;
  onProgress: (sent: number) => void;
  // Aynı dosya daha önce yüklendiyse sunucunun mesajıyla sorulur; true dönerse yine de yüklenir.
  onDuplicate?: (message: string) => boolean | Promise<boolean>;
};

export function uploadToPanel(file: File, folderId: number | null, token: string, opts: Common) {
  return uploadResumable({
    file,
    token,
    ...opts,
    startPath: '/api/panel/uploads',
    startBody: { folderId },
    completePath: (id) => `/api/panel/uploads/${id}/complete`,
    cancelPath: (id) => `/api/panel/uploads/${id}`,
  });
}

// Yönetici: müşteriye teslim dosyası yükler (müşterinin "Teslim edilenler" bölümüne).
// dirs doluysa dosya bir klasörün parçasıdır; haber verme işi klasör bitince tek seferde yapılır.
export function uploadDelivery(file: File, userId: number, token: string, opts: Common, dirs: string[] = []) {
  return uploadResumable({
    file,
    token,
    ...opts,
    startPath: `/api/panel-admin/clients/${userId}/deliveries`,
    startBody: { dirs },
    completeBody: { silent: dirs.length > 0 },
    completePath: (id) => `/api/panel-admin/deliveries/${id}/complete`,
    cancelPath: (id) => `/api/panel-admin/deliveries/${id}`,
  });
}

// Kullanıcı "tekrar yükleme" dediği için atlanan dosya (hata sayılmaz).
export class SkippedUpload extends Error {}

async function uploadResumable({
  file,
  token,
  task,
  onProgress,
  onDuplicate,
  startPath,
  startBody,
  completeBody,
  completePath,
  cancelPath,
}: Common & {
  file: File;
  token: string;
  startPath: string;
  startBody: Record<string, unknown>;
  completeBody?: Record<string, unknown>;
  completePath: (id: number) => string;
  cancelPath: (id: number) => string;
}) {
  const start = (force: boolean) =>
    apiFetch<{ uploadId: number; uploadUrl: string }>(startPath, {
      method: 'POST',
      token,
      body: { name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream', force, ...startBody },
    });
  let session: { uploadId: number; uploadUrl: string };
  try {
    session = await start(false);
  } catch (err) {
    if ((err as ApiError).status === 409 && onDuplicate && (await onDuplicate((err as Error).message))) {
      session = await start(true);
    } else if ((err as ApiError).status === 409) {
      throw new SkippedUpload('Daha önce yüklendiği için atlandı.');
    } else {
      throw err;
    }
  }
  const { uploadId, uploadUrl } = session;

  const askOffset = async () => {
    const st = await put(uploadUrl, null, `bytes */${file.size}`, task).catch(() => null);
    if (st && (st.status === 200 || st.status === 201)) return { done: JSON.parse(st.body) as { id: string } };
    if (st && st.status === 308) return { offset: nextFromRange(st.range) ?? 0 };
    return null;
  };

  try {
    const total = file.size;
    let offset = 0;
    let retries = 0;
    let driveFile: { id: string } | null = null;

    while (!driveFile) {
      if (task.paused) {
        await task.waitIfPaused();
        if (task.canceled) throw canceledError();
        // Duraklatma sırasında yarım kalan parçayı Drive'a sorup kaldığı yerden devam et.
        const st = await askOffset();
        if (st?.done) {
          driveFile = st.done;
          break;
        }
        if (st) offset = st.offset!;
        onProgress(offset);
      }
      if (task.canceled) throw canceledError();
      const end = Math.min(offset + CHUNK, total) - 1;
      try {
        const res = await put(uploadUrl, file.slice(offset, end + 1), `bytes ${offset}-${end}/${total}`, task, (loaded) =>
          onProgress(offset + loaded)
        );
        if (res.status === 200 || res.status === 201) {
          driveFile = JSON.parse(res.body);
        } else if (res.status === 308) {
          // Range başlığı okunamazsa parçanın tamamı alınmış kabul edilir.
          offset = nextFromRange(res.range) ?? end + 1;
          retries = 0;
        } else if (res.status >= 500 || res.status === 429) {
          throw new Error('retry');
        } else {
          throw new Error(`Yükleme reddedildi (${res.status}).`);
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        if ((err as Error).message === 'paused') continue;
        if ((err as Error).message !== 'network' && (err as Error).message !== 'retry') throw err;
        if (++retries > MAX_RETRIES) throw new Error('Bağlantı sorunu nedeniyle yükleme tamamlanamadı.');
        await sleep(Math.min(30000, 1000 * 2 ** retries));
        // Drive'a ne kadarının ulaştığını sor, oradan devam et.
        const st = await askOffset();
        if (st?.done) driveFile = st.done;
        else if (st) offset = st.offset!;
      }
      onProgress(offset);
    }

    onProgress(total);
    await apiFetch(completePath(uploadId), { method: 'POST', token, body: { driveFileId: driveFile.id, ...completeBody } });
  } catch (err) {
    apiFetch(cancelPath(uploadId), { method: 'DELETE', token }).catch(() => {});
    throw err;
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('tr-TR', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

// Tarayıcılar dosya seçicide kamera seçeneğini kapatmaya izin vermiyor. Kamerayla o an
// çekilen dosyanın "son değiştirilme" zamanı şimdiki ana çok yakın olur; böyle dosyaları
// reddederek yalnızca önceden kaydedilmiş (galeri/bilgisayar) dosyaların yüklenmesini sağlarız.
export const CAMERA_MESSAGE = 'Kamerayla anında çekim yüklenemez. Lütfen galeriden veya bilgisayardan kayıtlı bir dosya seçin.';
export function isCameraCapture(file: File) {
  return file.lastModified > 0 && Date.now() - file.lastModified < 20_000;
}
