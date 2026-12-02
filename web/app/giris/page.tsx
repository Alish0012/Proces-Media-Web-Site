'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';
import PromoCodePanel from '@/components/PromoCodePanel';

type Tab = 'member' | 'influencer' | 'code';

const tabs: { value: Tab; label: string }[] = [
  { value: 'member', label: 'Üye Girişi' },
  { value: 'influencer', label: 'Influencer Girişi' },
  { value: 'code', label: 'Promosyon Kodu' },
];

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const initialTab = searchParams.get('panel') as Tab | null;
  const [tab, setTab] = useState<Tab>(
    initialTab && tabs.some((t) => t.value === initialTab) ? initialTab : 'member'
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const as = tab === 'influencer' ? 'influencer' : 'member';
      await login(email, password, as);
      router.push(searchParams.get('next') || (as === 'influencer' ? '/hesabim/profil' : '/hesabim/profil'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Giriş başarısız.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageTransition>
      <section className="container-page flex min-h-[70vh] flex-col items-center justify-center py-20">
        <div className="mb-8 max-w-md text-center">
          <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">Proces Media&apos;ya Hoş Geldiniz</h1>
          <p className="mt-3 text-white/60">Hesabınıza giriş yaparak size özel özelliklere erişebilirsiniz.</p>
        </div>
        <div className="mb-6 flex w-full max-w-md flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTab(t.value);
                setError(null);
              }}
              className={`flex-1 rounded-full border px-3 py-2 text-xs transition sm:text-sm ${
                tab === t.value
                  ? 'border-accent-500 bg-accent-500/15 text-white'
                  : 'border-white/15 text-white/60 hover:border-white/30'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'code' ? (
          <PromoCodePanel />
        ) : (
        <motion.form
          key={tab}
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="card w-full max-w-md p-8"
        >
          <h2 className="font-display text-2xl font-semibold text-paper">
            {tab === 'influencer' ? 'İçerik Üretici Paneli' : 'Hesabınıza Giriş Yapın'}
          </h2>
          {tab === 'influencer' && (
            <p className="mt-2 text-sm text-white/50">
              Influencer hesapları ekibimiz tarafından tanımlanır. Hesabınız tanımlı değilse bizimle iletişime geçin.
            </p>
          )}

          <div className="mt-8 space-y-4">
            <input
              type="email"
              required
              placeholder="E-posta Adresi"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
            />
            <input
              type="password"
              required
              placeholder="Şifre"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
            />
          </div>

          {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

          <button type="submit" disabled={loading} className="btn-noir mt-6 w-full disabled:opacity-50">
            {loading ? 'Giriş yapılıyor...' : 'Giriş Yap'}
          </button>

          <div className="mt-6 flex justify-between text-sm text-white/50">
            <Link href="/sifremi-unuttum" className="hover:text-white">
              Şifrenizi mi Unuttunuz?
            </Link>
            <Link href="/kayit" className="hover:text-white">
              Hesabınız yok mu? Kayıt olun
            </Link>
          </div>
        </motion.form>
        )}
      </section>
    </PageTransition>
  );
}
