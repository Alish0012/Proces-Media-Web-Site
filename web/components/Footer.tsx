import Link from 'next/link';
import Image from 'next/image';
import { SHOW_INFLUENCERS } from '@/lib/featureFlags';

const trustBadges = [
  {
    title: 'Tasarım',
    text: 'Marka kimliği, sosyal medya görselleri ve yayıncı tasarımları.',
  },
  {
    title: 'Video Edit & Kurgu',
    text: 'Profesyonel kurgu, renk düzenleme ve dinamik görsel anlatım.',
  },
  {
    title: 'Reklam & Sosyal Medya',
    text: 'Veriye dayalı reklam yönetimi ve düzenli sosyal medya yönetimi.',
  },
  {
    title: 'İçerik Planlaması',
    text: 'Hedef kitlenize uygun, stratejik ve sürdürülebilir içerik planları.',
  },
];

export default function Footer() {
  return (
    <footer className="pb-12 pt-10">
      <div className="container-page">
        <div className="grid gap-px overflow-hidden rounded-2xl bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          {trustBadges.map((badge) => (
            <div key={badge.title} className="bg-surface p-6">
              <p className="text-sm font-medium text-paper">{badge.title}</p>
              <p className="mt-2 text-xs leading-relaxed text-white/40">{badge.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col justify-between gap-12 border-t border-white/10 pt-10 md:flex-row">
          <div>
            <p className="font-display flex items-center gap-2 text-lg font-semibold">
              <Image src="/pm-logo.png" alt="Proces Media" width={28} height={28} className="rounded-md" />
              Proces Media
            </p>
            <p className="mt-3 max-w-xs text-sm text-white/40">
              Tasarım, video prodüksiyonu ve dijital medya alanında yaratıcı çözümler sunan medya ajansı.
            </p>
          </div>

          <div className="flex flex-wrap gap-16">
            <div>
              <p className="section-label">Menü</p>
              <div className="mt-4 flex flex-col gap-2 text-sm text-white/60">
                <Link href="/hizmetlerimiz" className="hover:text-paper">Hizmetlerimiz</Link>
                <Link href="/portfolyo" className="hover:text-paper">Portföy</Link>
                <Link href="/referanslar" className="hover:text-paper">Referanslar</Link>
                {SHOW_INFLUENCERS && (
                  <Link href="/influencerlar" className="hover:text-paper">Influencer&apos;lar</Link>
                )}
              </div>
            </div>

            <div>
              <p className="section-label">Kurumsal</p>
              <div className="mt-4 flex flex-col gap-2 text-sm text-white/60">
                <Link href="/hakkimizda" className="hover:text-paper">Hakkımızda</Link>
                <Link href="/dilek-ve-oneri" className="hover:text-paper">İletişim</Link>
                <Link href="/hesabim" className="hover:text-paper">Hesabım</Link>
                <Link href="/panel" className="hover:text-paper">Müşteri Paneli</Link>
                <Link href="/gizlilik" className="hover:text-paper">Gizlilik Politikası</Link>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-10 text-xs text-white/30">
          © {new Date().getFullYear()} Proces Media. Tüm hakları saklıdır.
        </p>
      </div>
    </footer>
  );
}
