'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import ProfileAvatar from '@/components/ProfileAvatar';
import { apiFetch } from '@/lib/api';
import { PublicProfile, socialPlatforms } from '@/lib/profiles';

export default function ReferenceProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    apiFetch<{ profile: PublicProfile }>(`/api/profiles/references/${encodeURIComponent(id)}`)
      .then((d) => setProfile(d.profile))
      .catch(() => setNotFound(true));
  }, [id]);

  return (
    <PageTransition>
      <section className="container-page py-20">
        <Link href="/referanslar" className="text-sm text-white/50 hover:text-white">
          ← Referanslarımız
        </Link>
        {notFound && <p className="mt-10 text-white/60">Profil bulunamadı.</p>}
        {profile && (
          <div className="mt-10 grid gap-10 md:grid-cols-[240px_1fr]">
            <ProfileAvatar name={profile.name} url={profile.avatar_url} className="aspect-square w-full max-w-[240px] rounded-3xl" />
            <div>
              <h1 className="font-display text-4xl font-semibold sm:text-5xl">{profile.name}</h1>
              {profile.intro && (
                <>
                  <h2 className="section-label mt-8 block">Hakkında</h2>
                  <p className="mt-2 text-lg text-white/70">{profile.intro}</p>
                </>
              )}
              {profile.bio && (
                <>
                  <h2 className="section-label mt-8 block">Biyografi</h2>
                  <p className="mt-2 whitespace-pre-line leading-relaxed text-white/60">{profile.bio}</p>
                </>
              )}
              {socialPlatforms.some((s) => profile.socials?.[s.key]) && (
                <h2 className="section-label mt-8 block">Sosyal Medya Hesapları</h2>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                {socialPlatforms
                  .filter((s) => profile.socials?.[s.key])
                  .map((s) => (
                    <a
                      key={s.key}
                      href={profile.socials[s.key]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-noir-outline !px-5 !py-2.5 text-sm"
                    >
                      {s.label}
                    </a>
                  ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </PageTransition>
  );
}
