import PageTransition from '@/components/PageTransition';
import BrandLogoMarquee from '@/components/BrandLogoMarquee';
import { brands } from '@/content/brands';
import ReferenceProfiles from '@/components/ReferenceProfiles';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Referanslarımız',
  description: 'Birlikte çalıştığımız içerik üreticilerini, yayıncıları ve iş ortaklarımızı keşfedin.',
};

export default function ReferencesPage() {
  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">Referanslarımız</span>
        <h1 className="font-display mt-4 max-w-2xl text-[clamp(2.75rem,6.5vw,5.25rem)] font-semibold leading-[1.05]">
          Birlikte Çalıştığımız İsimler
        </h1>
        <p className="mt-4 max-w-xl text-white/60">
          Birlikte çalıştığımız içerik üreticilerini, yayıncıları ve iş ortaklarımızı keşfedin.
        </p>

        <div className="mt-14">
          <BrandLogoMarquee brands={brands} />
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {brands.map((brand) => (
            <div
              key={brand.name}
              className="card flex h-28 items-center justify-center p-6 text-center text-white/70"
            >
              <span className="font-semibold">{brand.name}</span>
            </div>
          ))}
        </div>

        <ReferenceProfiles />
      </section>
    </PageTransition>
  );
}
