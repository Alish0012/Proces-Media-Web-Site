'use client';

import { useEffect, useState } from 'react';
import ProfileAvatar from '@/components/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { PublicProfile, socialPlatforms } from '@/lib/profiles';

type AdminProfile = PublicProfile & {
  email: string;
  role: string;
  is_reference: boolean;
  created_at: string;
  referred_code: string | null;
  referred_by: string | null;
  referred_at: string | null;
};

const roleLabel: Record<string, string> = {
  member: 'Üye',
  influencer: 'Influencer',
  admin: 'Yönetici',
  super_admin: 'Süper Yönetici',
};

// Yönetici bir kullanıcıya tıklayınca açılan profil penceresi.
export default function UserProfileModal({ userId, onClose }: { userId: number | null; onClose: () => void }) {
  const { token } = useAuth();
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    setProfile(null);
    setError(null);
    apiFetch<{ profile: AdminProfile }>(`/api/profiles/admin/users/${userId}`, { token })
      .then((d) => setProfile(d.profile))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Profil yüklenemedi.'));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [userId, token, onClose]);

  if (!userId) return null;
  const socials = profile ? socialPlatforms.filter((s) => profile.socials?.[s.key]) : [];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="card max-h-[90vh] w-full max-w-lg overflow-y-auto p-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          <button onClick={onClose} className="text-white/50 hover:text-white" aria-label="Kapat">✕</button>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {!profile && !error && <p className="text-white/50">Yükleniyor...</p>}
        {profile && (
          <div className="space-y-5">
            <div className="flex items-center gap-5">
              <ProfileAvatar name={profile.name} url={profile.avatar_url} className="h-24 w-24 shrink-0 rounded-full" />
              <div className="min-w-0">
                <p className="font-display text-2xl font-semibold text-paper">{profile.name}</p>
                <a href={`mailto:${profile.email}`} className="block truncate text-sm text-white/60 hover:text-white">
                  {profile.email}
                </a>
                <p className="mt-1 text-xs text-white/40">
                  {roleLabel[profile.role] || profile.role}
                  {profile.is_reference && ' · Referans'}
                  {' · '}Üyelik: {new Date(profile.created_at).toLocaleDateString('tr-TR')}
                </p>
              </div>
            </div>
            {profile.referred_code && (
              <p className="rounded-xl border border-accent-500/30 bg-accent-500/10 px-4 py-2.5 text-sm text-paper">
                Promosyon kodu: <b>{profile.referred_code}</b>
                {profile.referred_by && <> · <b>{profile.referred_by}</b> aracılığıyla geldi</>}
                {profile.referred_at && (
                  <span className="text-white/40"> · {new Date(profile.referred_at).toLocaleDateString('tr-TR')}</span>
                )}
              </p>
            )}
            {profile.intro && <p className="text-paper">{profile.intro}</p>}
            {profile.bio ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-white/70">{profile.bio}</p>
            ) : (
              !profile.intro && <p className="text-sm text-white/40">Kullanıcı henüz profil bilgisi eklememiş.</p>
            )}
            {socials.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {socials.map((s) => (
                  <a
                    key={s.key}
                    href={profile.socials[s.key]}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="rounded-full border border-white/15 px-4 py-1.5 text-sm text-white/80 hover:border-white/40 hover:text-white"
                  >
                    {s.label} ↗
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
