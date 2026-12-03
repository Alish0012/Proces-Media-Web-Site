'use client';

import { useRef, useState } from 'react';
import { API_URL, ApiError } from '@/lib/api';
import { CAMERA_MESSAGE, isCameraCapture } from '@/lib/panelUpload';

// Görseli tarayıcıda küçültüp (en uzun kenar maxSize px) WEBP/JPEG olarak sunucuya yükler.
// GIF'ler animasyon bozulmasın diye olduğu gibi gönderilir.
async function shrink(file: File, maxSize: number): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('Bu dosya okunamadı. JPG, PNG veya WEBP seçin.');
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const toBlob = (type: string) =>
    new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.86));
  const blob = (await toBlob('image/webp')) || (await toBlob('image/jpeg'));
  if (!blob) throw new Error('Görsel hazırlanamadı.');
  return blob;
}

export async function uploadImage(file: File, token: string, maxSize = 1600) {
  const blob = await shrink(file, maxSize);
  const res = await fetch(`${API_URL}/api/images`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': blob.type || 'application/octet-stream' },
    body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Görsel yüklenemedi.', res.status);
  return data.url as string;
}

// Bilgisayardan seç / sürükle-bırak. İsteyen yine bağlantı yapıştırabilir.
export default function ImageUpload({
  value,
  onChange,
  token,
  label = 'Görsel',
  maxSize = 1600,
  allowUrl = true,
}: {
  value: string;
  onChange: (url: string) => void;
  token: string | null;
  label?: string;
  maxSize?: number;
  allowUrl?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUrl, setShowUrl] = useState(false);
  const [drag, setDrag] = useState(false);

  async function pick(file?: File | null) {
    if (!file || !token) return;
    if (!file.type.startsWith('image/')) return setError('Lütfen bir görsel dosyası seçin.');
    if (isCameraCapture(file)) return setError(CAMERA_MESSAGE);
    setError(null);
    setBusy(true);
    try {
      onChange(await uploadImage(file, token, maxSize));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Görsel yüklenemedi.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="min-w-0 flex-1">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer.files[0]);
        }}
        className={`flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-sm transition ${
          drag ? 'border-accent-500 bg-accent-500/10' : 'border-white/15'
        }`}
      >
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => input.current?.click()}
          className="btn-noir-outline !px-4 !py-2 disabled:opacity-50"
        >
          {busy ? 'Yükleniyor...' : value ? `${label} değiştir` : `${label} yükle`}
        </button>
        <span className="text-white/40">veya sürükleyip bırakın</span>
        {value && !busy && (
          <button type="button" onClick={() => onChange('')} className="ml-auto text-white/50 hover:text-red-400">
            Kaldır
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </div>
      {allowUrl && (
        <button type="button" onClick={() => setShowUrl(!showUrl)} className="mt-2 text-xs text-white/40 hover:text-white/70">
          {showUrl ? 'Bağlantı alanını gizle' : 'Bağlantı ile eklemek istiyorum'}
        </button>
      )}
      {allowUrl && showUrl && (
        <input
          type="url"
          placeholder="https://..."
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="input-field mt-2"
        />
      )}
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
