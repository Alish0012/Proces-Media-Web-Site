'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';

export default function AccountPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.push('/giris?next=/hesabim');
  }, [loading, user, router]);

  if (loading || !user) return null;

  return (
    <PageTransition>
      <section className="container-page py-20">
        <span className="section-label">Hesabım</span>
        <h1 className="font-display mt-4 text-5xl font-semibold sm:text-6xl">{user.name}</h1>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="card mt-10 max-w-lg p-8"
        >
          <p className="text-sm text-white/50">Ad Soyad</p>
          <p className="text-lg text-paper">{user.name}</p>

          <p className="mt-6 text-sm text-white/50">E-posta</p>
          <p className="text-lg text-paper">{user.email}</p>

          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/hesabim/profil" className="btn-noir-outline inline-flex">
              Profilimi Düzenle
            </a>
          </div>
        </motion.div>
      </section>
    </PageTransition>
  );
}
