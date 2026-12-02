'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';

export const PROMO_STORAGE_KEY = 'procesmedia_promo';

export type PromoInfo = {
  code: string;
  discountType: 'percent' | 'amount';
  discountValue: number;
  discount: number | null;
};

export function readStoredPromo(): string | null {
  try {
    return localStorage.getItem(PROMO_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storePromo(code: string | null) {
  try {
    if (code) localStorage.setItem(PROMO_STORAGE_KEY, code);
    else localStorage.removeItem(PROMO_STORAGE_KEY);
  } catch {}
}

export function describePromo(p: PromoInfo) {
  return p.discountType === 'percent'
    ? `%${p.discountValue} indirim`
    : `${p.discountValue.toLocaleString('tr-TR')} TRY indirim`;
}

// Kod sunucuda doğrulanır; geçerliyse sepette kullanılmak üzere saklanır.
// subtotal verilirse (sepet) indirim tutarı da hesaplanır.
export default function PromoCodePanel({
  subtotal,
  onChange,
  compact = false,
}: {
  subtotal?: number;
  onChange?: (promo: PromoInfo | null) => void;
  compact?: boolean;
}) {
  const { user, token } = useAuth();
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState<PromoInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function validate(raw: string, silent = false) {
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<PromoInfo>('/api/promo/validate', {
        method: 'POST',
        token,
        body: { code: raw, subtotal },
      });
      setApplied(data);
      storePromo(data.code);
      onChange?.(data);
    } catch (err) {
      setApplied(null);
      storePromo(null);
      onChange?.(null);
      if (!silent) {
        setError(
          err instanceof ApiError && err.status === 400
            ? 'Girdiğiniz promosyon kodu geçersiz veya süresi dolmuş.'
            : 'Kod doğrulanamadı, lütfen tekrar deneyin.'
        );
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const stored = readStoredPromo();
    if (stored && token) {
      setCode(stored);
      validate(stored, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, subtotal]);

  function remove() {
    setApplied(null);
    setCode('');
    storePromo(null);
    onChange?.(null);
  }

  const body = !user ? (
    <p className="text-sm text-white/50">
      Promosyon kodu kullanmak için{' '}
      <Link href="/giris" className="text-accent-400 hover:underline">
        giriş yapın
      </Link>
      .
    </p>
  ) : applied ? (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-accent-500/40 bg-accent-500/10 px-4 py-3 text-sm">
      <span className="text-paper">
        Promosyon kodunuz başarıyla uygulandı: <b>{applied.code}</b> — {describePromo(applied)}
      </span>
      <button type="button" onClick={remove} className="text-white/50 hover:text-red-400">
        Kaldır
      </button>
    </div>
  ) : (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) validate(code.trim());
      }}
      className="flex gap-2"
    >
      <input
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="Promosyon kodu"
        className="input-field !py-2.5"
      />
      <button type="submit" disabled={loading} className="btn-noir !px-5 !py-2.5 disabled:opacity-50">
        {loading ? 'Kontrol ediliyor...' : 'Kodu Uygula'}
      </button>
    </form>
  );

  if (compact) {
    return (
      <div className="space-y-2">
        {body}
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <div className="card w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold text-paper">Promosyon Kodunu Kullan</h1>
      <p className="mb-6 mt-2 text-sm text-white/50">
        Size özel indirim ve avantajlardan yararlanmak için promosyon kodunuzu girin.
      </p>
      {body}
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {applied && (
        <Link href="/sepet" className="btn-noir-outline mt-6 inline-flex">
          Sepete Git
        </Link>
      )}
    </div>
  );
}
