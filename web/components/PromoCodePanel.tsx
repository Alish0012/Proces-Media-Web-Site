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

// Hesaba kod ekleme (profil / giriş sayfası): kod kullanıcının hesabına kaydedilir, böylece
// yönetici kullanıcının hangi kodla (hangi influencer'dan) geldiğini görür. Giriş yapılmamışsa
// kod saklanır ve giriş/kayıt sonrası otomatik eklenir (PromoAutoRedeem).
function AccountPromo({ compact }: { compact: boolean }) {
  const { user, token } = useAuth();
  const [code, setCode] = useState('');
  const [mine, setMine] = useState<string | null | undefined>(undefined);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setMine(null);
      setSaved(readStoredPromo());
      return;
    }
    apiFetch<{ code: string | null }>('/api/promo/mine', { token })
      .then((d) => setMine(d.code))
      .catch(() => setMine(null));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const raw = code.trim().toUpperCase();
    if (!raw) return;
    setError(null);
    if (!user) {
      storePromo(raw);
      setSaved(raw);
      setCode('');
      return;
    }
    setLoading(true);
    try {
      const d = await apiFetch<{ code: string }>('/api/promo/redeem', { method: 'POST', token, body: { code: raw } });
      setMine(d.code);
      storePromo(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 409
          ? err.message
          : err instanceof ApiError && err.status === 400
            ? 'Girdiğiniz promosyon kodu geçersiz veya süresi dolmuş.'
            : 'Kod kaydedilemedi, lütfen tekrar deneyin.'
      );
    } finally {
      setLoading(false);
    }
  }

  const body =
    mine === undefined ? (
      <p className="text-sm text-white/40">Yükleniyor...</p>
    ) : mine ? (
      <div className="rounded-xl border border-accent-500/40 bg-accent-500/10 px-4 py-3 text-sm text-paper">
        Promosyon kodunuz hesabınıza kaydedildi: <b>{mine}</b>
      </div>
    ) : !user && saved ? (
      <div className="space-y-2 text-sm">
        <div className="rounded-xl border border-accent-500/40 bg-accent-500/10 px-4 py-3 text-paper">
          <b>{saved}</b> kodu kaydedildi. Giriş yaptığınızda veya kayıt olduğunuzda hesabınıza eklenecek.
        </div>
        <Link href="/kayit" className="text-accent-400 hover:underline">Hesabınız yoksa kayıt olun →</Link>
      </div>
    ) : (
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Promosyon kodu"
          className="input-field !py-2.5"
        />
        <button type="submit" disabled={loading} className="btn-noir shrink-0 !px-5 !py-2.5 disabled:opacity-50">
          {loading ? 'Kontrol ediliyor...' : 'Kodu Kaydet'}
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
      <h1 className="font-display text-2xl font-semibold text-paper">Promosyon Kodunu Gir</h1>
      <p className="mb-6 mt-2 text-sm text-white/50">Size verilen promosyon kodunu girin.</p>
      {body}
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
    </div>
  );
}

// Giriş/kayıt öncesi girilen kod, oturum açılınca hesaba otomatik eklenir.
export function PromoAutoRedeem() {
  const { token } = useAuth();
  useEffect(() => {
    const stored = readStoredPromo();
    if (!token || !stored) return;
    apiFetch('/api/promo/redeem', { method: 'POST', token, body: { code: stored } })
      .then(() => storePromo(null))
      .catch((err) => {
        // Geçersiz kod ya da hesapta zaten kod var: saklamaya devam etme.
        if (err instanceof ApiError && (err.status === 400 || err.status === 409)) storePromo(null);
      });
  }, [token]);
  return null;
}

// Sepet: kod sunucuda doğrulanır ve indirim hesaplanır. Diğer yerlerde hesaba kaydedilir.
export default function PromoCodePanel({
  subtotal,
  onChange,
  compact = false,
}: {
  subtotal?: number;
  onChange?: (promo: PromoInfo | null) => void;
  compact?: boolean;
}) {
  if (subtotal === undefined) return <AccountPromo compact={compact} />;
  return <CartPromo subtotal={subtotal} onChange={onChange} compact={compact} />;
}

function CartPromo({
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
