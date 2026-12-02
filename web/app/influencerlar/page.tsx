import PageTransition from '@/components/PageTransition';
import InfluencerCard from '@/components/InfluencerCard';
import { influencers } from '@/content/influencers';

export default function InfluencersPage() {
  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">İş Birlikleri</span>
        <h1 className="font-display mt-4 max-w-2xl text-[clamp(2.75rem,6.5vw,5.25rem)] font-semibold leading-[1.05]">
          Influencer&apos;larımız
        </h1>
        <p className="mt-4 max-w-xl text-white/60">
          Ürünlerimizi içerikleriyle hayata geçiren, birlikte çalışmaktan gurur duyduğumuz
          içerik üreticileri.
        </p>

        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {influencers.map((influencer, i) => (
            <InfluencerCard key={influencer.handle} influencer={influencer} index={i} />
          ))}
        </div>
      </section>
    </PageTransition>
  );
}
