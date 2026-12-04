'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import ProfileAvatar from '@/components/ProfileAvatar';
import ImageUpload from '@/components/ImageUpload';
import PromoCodePanel from '@/components/PromoCodePanel';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { PublicProfile, Socials, socialPlatforms } from '@/lib/profiles';

export default function ProfileEditPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [intro, setIntro] = useState('');
  const [bio, setBio] = useState('');
  const [socials, setSocials] = useState<Socials>({});
  const [isReference, setIsReference] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push('/giris?next=/hesabim/profil');
  }, [loading, user, router]);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ profile: PublicProfile & { is_reference: boolean } }>('/api/profiles/me', { token }).then(
      ({ profile }) => {
        setName(profile.name);
        setAvatarUrl(profile.avatar_url || '');
        setIntro(profile.intro);
        setBio(profile.bio);
        setSocials(profile.socials || {});
        setIsReference(profile.is_reference);
      }
    );
  }, [token]);

  if (loading || !user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    setSaving(true);
    try {
      await apiFetch('/api/profiles/me', {
        method: 'PUT',
        token,
        body: { name, avatarUrl: avatarUrl.trim() || null, intro, bio, socials },
      });
      setStatus({ ok: true, text: 'Profil bilgileriniz başarıyla güncellendi.' });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof ApiError ? err.message : 'Kaydedilemedi.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageTransition>
      <section className="container-page py-20">
        <span className="section-label">Hesabım</span>
        <h1 className="font-display mt-4 text-5xl font-semibold sm:text-6xl">Profilim</h1>
        <p className="mt-3 text-white/60">Profil bilgilerinizi düzenleyin ve dijital kimliğinizi oluşturun.</p>
        {isReference && (
          <p className="mt-3 text-sm text-white/50">
            Profiliniz Referanslar sayfasında herkese açık olarak gösteriliyor.
          </p>
        )}

        <form onSubmit={handleSubmit} className="card mt-10 max-w-2xl space-y-4 p-8">
          <div className="flex items-center gap-5">
            <ProfileAvatar name={name || user.name} url={avatarUrl || null} className="h-20 w-20 shrink-0 rounded-full" />
            <ImageUpload value={avatarUrl} onChange={setAvatarUrl} token={token} label="Fotoğraf" maxSize={600} />
          </div>
          <input required placeholder="Ad Soyad" value={name} onChange={(e) => setName(e.target.value)} className="input-field" />
          <input
            placeholder="Hakkımda (kısa tanıtım)"
            maxLength={300}
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
            className="input-field"
          />
          <textarea
            rows={5}
            maxLength={2000}
            placeholder="Biyografi"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="input-field resize-none"
          />

          <p className="pt-2 text-sm text-white/50">Sosyal Medya Hesapları</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {socialPlatforms.map((s) => (
              <input
                key={s.key}
                type="url"
                placeholder={`${s.label} (https://...)`}
                value={socials[s.key] || ''}
                onChange={(e) => setSocials((prev) => ({ ...prev, [s.key]: e.target.value }))}
                className="input-field"
              />
            ))}
          </div>

          {status && <p className={`text-sm ${status.ok ? 'text-green-400' : 'text-red-400'}`}>{status.text}</p>}

          <button type="submit" disabled={saving} className="btn-noir w-full disabled:opacity-50">
            {saving ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
          </button>
        </form>

        {/* Girişte promosyon kodunu girmeyi unutanlar buradan ekleyebilir; kod sepette uygulanır. */}
        <div id="promosyon" className="card mt-8 max-w-2xl scroll-mt-28 space-y-4 p-8">
          <div>
            <p className="font-display text-xl font-semibold text-paper">Promosyon Kodu</p>
            <p className="mt-1 text-sm text-white/50">
              Size verilen promosyon kodunu buraya girin. Kod kaydedilir ve alışverişte sepetinizde otomatik uygulanır.
            </p>
          </div>
          <PromoCodePanel compact />
          <Link href="/sepet" className="inline-block text-sm text-accent-400 hover:underline">Sepete git →</Link>
        </div>
      </section>
    </PageTransition>
  );
}
