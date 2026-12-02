'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { services } from '@/content/services';

type Category = 'oneri' | 'hata' | 'diger' | 'hizmet';

const categories: { value: Category; label: string }[] = [
  { value: 'hizmet', label: 'Hizmet Talebi' },
  { value: 'oneri', label: 'Öneri' },
  { value: 'hata', label: 'Hata Bildirimi' },
  { value: 'diger', label: 'Diğer' },
];

export default function FeedbackPage() {
  return (
    <Suspense>
      <FeedbackForm />
    </Suspense>
  );
}

function FeedbackForm() {
  const { user, token, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialService = searchParams.get('hizmet');
  const validInitial = services.some((s) => s.slug === initialService) ? initialService! : '';
  const [service, setService] = useState(validInitial);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState<Category>(validInitial ? 'hizmet' : 'oneri');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      const next = validInitial ? `/dilek-ve-oneri?hizmet=${validInitial}` : '/dilek-ve-oneri';
      router.push(`/giris?next=${encodeURIComponent(next)}`);
    }
  }, [authLoading, user, router, validInitial]);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setEmail(user.email);
    }
  }, [user]);

  if (authLoading || !user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch<{ message: string }>('/api/feedback', {
        method: 'POST',
        token,
        body: { name, email, category, message, ...(category === 'hizmet' ? { service } : {}) },
      });
      setSent(true);
      setMessage('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gönderilemedi, lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageTransition>
      <section className="container-page py-20">
        <span className="section-label">İletişim</span>
        <h1 className="font-display mt-4 text-5xl font-semibold sm:text-6xl">Birlikte Harika İşler Üretelim</h1>
        <p className="mt-3 max-w-xl text-white/60">
          Projenizi bizimle paylaşın, markanız için en doğru çözümleri birlikte geliştirelim.
        </p>

        <div className="mt-12 max-w-xl">
          {sent ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="card p-8 text-center"
            >
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-500/15 text-2xl">
                ✓
              </div>
              <h2 className="font-display text-xl font-semibold text-paper">Teşekkürler!</h2>
              <p className="mt-2 text-white/60">Mesajınız başarıyla iletildi. En kısa sürede sizinle iletişime geçeceğiz.</p>
              <button onClick={() => setSent(false)} className="btn-noir-outline mt-6">
                Yeni Mesaj Gönder
              </button>
            </motion.div>
          ) : (
            <motion.form
              onSubmit={handleSubmit}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="card space-y-4 p-8"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="Ad Soyad"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-field"
                />
                <input
                  type="email"
                  required
                  placeholder="E-posta Adresi"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setCategory(c.value)}
                    className={`rounded-full border px-4 py-2 text-sm transition ${
                      category === c.value
                        ? 'border-accent-500 bg-accent-500/15 text-white'
                        : 'border-white/15 text-white/60 hover:border-white/30'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {category === 'hizmet' && (
                <select
                  required
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="input-field"
                >
                  <option value="" className="bg-surface">İlgilendiğiniz Hizmet</option>
                  {services.map((s) => (
                    <option key={s.slug} value={s.slug} className="bg-surface">
                      {s.title}
                    </option>
                  ))}
                </select>
              )}

              <textarea
                required
                rows={5}
                placeholder="Mesajınız"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="input-field resize-none"
              />

              {error && <p className="text-sm text-red-400">{error}</p>}

              <button type="submit" disabled={loading} className="btn-noir w-full disabled:opacity-50">
                {loading ? 'Gönderiliyor...' : 'Mesaj Gönder'}
              </button>
            </motion.form>
          )}
        </div>
      </section>
    </PageTransition>
  );
}
