'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import type { PublicProfile } from '@/lib/profiles';
import ProfileAvatar from './ProfileAvatar';

// Yönetici panelinden "referans" olarak işaretlenen gerçek kullanıcı profilleri.
export default function ReferenceProfiles() {
  const [profiles, setProfiles] = useState<PublicProfile[] | null>(null);

  useEffect(() => {
    apiFetch<{ profiles: PublicProfile[] }>('/api/profiles/references')
      .then((d) => setProfiles(d.profiles))
      .catch(() => setProfiles([]));
  }, []);

  if (!profiles) return null;
  if (profiles.length === 0) {
    return <p className="mt-20 text-white/50">İş birliklerimiz yakında burada paylaşılacak.</p>;
  }

  return (
    <div className="mt-20">
      <h2 className="font-display text-3xl font-semibold">İçerik Üreticileri ve İş Ortaklarımız</h2>
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {profiles.map((p) => (
          <Link key={p.id} href={`/referanslar/${p.id}`} className="card group block p-6 text-center">
            <ProfileAvatar name={p.name} url={p.avatar_url} className="mx-auto h-24 w-24 rounded-full" />
            <p className="font-display mt-4 font-semibold text-paper">{p.name}</p>
            {p.intro && <p className="mt-2 line-clamp-3 text-sm text-white/60">{p.intro}</p>}
            <span className="mt-4 inline-block text-sm text-accent-400">Profili İncele →</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
