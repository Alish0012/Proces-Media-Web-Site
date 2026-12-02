import PageTransition from '@/components/PageTransition';
import ServiceCard from '@/components/ServiceCard';
import { services } from '@/content/services';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Hizmetlerimiz',
  description:
    'Tasarım, yayıncı tasarımları, video edit ve kurgu, reklam yönetimi, sosyal medya yönetimi ve içerik planlaması hizmetleri.',
};

export default function ServicesPage() {
  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">Hizmetlerimiz</span>
        <h1 className="font-display mt-4 max-w-2xl text-[clamp(2.75rem,6.5vw,5.25rem)] font-semibold leading-[1.05]">
          Markanız İçin Yaratıcı Çözümler
        </h1>
        <p className="mt-4 max-w-xl text-white/60">
          Fikirden üretime, tasarımdan dijital stratejiye kadar markanızın ihtiyaç duyduğu çözümleri tek çatı altında sunuyoruz.
        </p>

        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s, i) => (
            <ServiceCard key={s.slug} service={s} index={i} />
          ))}
        </div>
      </section>
    </PageTransition>
  );
}
