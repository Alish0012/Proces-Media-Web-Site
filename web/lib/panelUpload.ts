import { apiFetch } from './api';

// Dosya tarayıcıdan doğrudan Google Drive'a parça parça (resumable) yüklenir; bizim
// sunucumuz yalnızca yükleme oturumunu açar ve bitince sonucu doğrular. Bağlantı koparsa
// Drive'a "nerede kalmıştık?" diye sorulup aynı yerden devam edilir.
const CHUNK = 16 * 1024 * 1024; // 256 KiB'nin katı olmalı (Drive kuralı)
const MAX_RETRIES = 8;

type PutResult = { status: number; range: string | null; body: string };

function put(url: string, body: Blob | null, range: string, onProgress?: (loaded: number) => void, signal?: AbortSignal) {
  return new Promise<PutResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Range', range);
    if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => resolve({ status: xhr.status, range: xhr.getResponseHeader('Range'), body: xhr.responseText });
    xhr.onerror = () => reject(new Error('network'));
    xhr.onabort = () => reject(new DOMException('İptal edildi', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

// "bytes=0-1234" → sıradaki bayt (1235)
const nextFromRange = (range: string | null) => {
  const m = range && /bytes=0-(\d+)/.exec(range);
  return m ? Number(m[1]) + 1 : null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function uploadToPanel(
  file: File,
  folderId: number | null,
  token: string,
  onProgress: (sent: number) => void,
  signal?: AbortSignal
) {
  const { uploadId, uploadUrl } = await apiFetch<{ uploadId: number; uploadUrl: string }>('/api/panel/uploads', {
    method: 'POST',
    token,
    body: { name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream', folderId },
  });

  try {
    const total = file.size;
    let offset = 0;
    let retries = 0;
    let driveFile: { id: string } | null = null;

    while (!driveFile) {
      const end = Math.min(offset + CHUNK, total) - 1;
      try {
        const res = await put(
          uploadUrl,
          file.slice(offset, end + 1),
          `bytes ${offset}-${end}/${total}`,
          (loaded) => onProgress(offset + loaded),
          signal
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
        if ((err as Error).message !== 'network' && (err as Error).message !== 'retry') throw err;
        if (++retries > MAX_RETRIES) throw new Error('Bağlantı sorunu nedeniyle yükleme tamamlanamadı.');
        await sleep(Math.min(30000, 1000 * 2 ** retries));
        // Drive'a ne kadarının ulaştığını sor, oradan devam et.
        const st = await put(uploadUrl, null, `bytes */${total}`, undefined, signal).catch(() => null);
        if (st && (st.status === 200 || st.status === 201)) driveFile = JSON.parse(st.body);
        else if (st && st.status === 308) offset = nextFromRange(st.range) ?? 0;
      }
      onProgress(offset);
    }

    onProgress(total);
    await apiFetch(`/api/panel/uploads/${uploadId}/complete`, {
      method: 'POST',
      token,
      body: { driveFileId: driveFile.id },
    });
  } catch (err) {
    apiFetch(`/api/panel/uploads/${uploadId}`, { method: 'DELETE', token }).catch(() => {});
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
