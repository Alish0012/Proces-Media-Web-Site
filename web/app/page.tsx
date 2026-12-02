import Link from 'next/link';
import AnimatedHero from '@/components/AnimatedHero';
import Capabilities from '@/components/Capabilities';
import BrandLogoMarquee from '@/components/BrandLogoMarquee';
import StatCounter from '@/components/StatCounter';
import StackingCards from '@/components/StackingCards';
import FadeList from '@/components/FadeList';
import PageTransition from '@/components/PageTransition';
import Magnetic from '@/components/Magnetic';
import { brands } from '@/content/brands';

const audience = [
  { label: 'Markalar ve İşletmeler' },
  { label: 'İçerik Üreticileri' },
  { label: 'Yayıncılar' },
  { label: 'Ajanslar' },
  { label: 'Girişimler' },
];

export default function HomePage() {
  return (
    <PageTransition>
      <AnimatedHero />

      <section className="container-page py-24">
        <span className="section-label mb-10 block">Birlikte Çalıştığımız Markalar</span>
        <BrandLogoMarquee brands={brands} />
      </section>

      <section className="container-page py-16">
        <span className="section-label mb-10 block">Uzmanlık Alanlarımız</span>
        <Capabilities />
      </section>

      <section className="container-page pb-16 pt-20">
        <p className="font-display text-2xl font-medium text-accent-500 sm:text-3xl">
          Her projeye aynı özen ve tutkuyla yaklaşıyoruz.
        </p>
      </section>

      <section className="border-y border-white/10">
        <div className="container-page grid divide-y divide-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="py-14 text-center">
            <StatCounter value={40} suffix="+" label="Mutlu Müşteri" color="accent" />
          </div>
          <div className="py-14 text-center">
            <StatCounter value={99} suffix="%" label="Destek Memnuniyeti" color="brand" icon="★" />
          </div>
          <div className="py-14 text-center">
            <StatCounter value={3} suffix="+" label="Yıllık Deneyim" color="accent" />
          </div>
        </div>
      </section>

      <section className="container-page py-28">
        <span className="section-label mb-10 block">Yaklaşımımız</span>
        <StackingCards />
      </section>

      <section className="relative overflow-hidden border-y border-white/10 bg-surface py-32 text-center">
        <div className="container-page relative z-10">
          <p className="font-display mx-auto max-w-3xl text-3xl font-medium leading-snug sm:text-5xl">
            <span className="bg-accent-500 px-2 text-white">Fikirleri,</span>
            <br className="hidden sm:block" /> izlenen ve hatırlanan işlere dönüştürüyoruz.
          </p>
        </div>
      </section>

      <section className="container-page py-28">
        <FadeList title="Kimlerle Çalışıyoruz" items={audience} />
      </section>

      <section className="container-page pt-16">
        <div className="rounded-t-[2.5rem] bg-accent-500 px-8 pb-16 pt-24 text-center sm:px-16">
          <h2 className="font-display mx-auto max-w-2xl text-5xl font-semibold leading-tight text-white sm:text-7xl">
            Aklınızda bir proje mi var?
            <br />
            Birlikte hayata geçirelim.
          </h2>
          <div className="mt-10">
            <Magnetic>
              <Link
                href="/dilek-ve-oneri"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-7 py-3.5 font-medium text-surface transition duration-300 hover:scale-[1.02] active:scale-[0.98]"
              >
                Bizimle İletişime Geç
              </Link>
            </Magnetic>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
