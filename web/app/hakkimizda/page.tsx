import PageTransition from '@/components/PageTransition';
import StatCounter from '@/components/StatCounter';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Hakkımızda',
  description:
    'Proces Media; tasarım, video prodüksiyonu, sosyal medya ve dijital reklam alanlarında yaratıcı çözümler sunan bir medya ajansıdır.',
};

export default function AboutPage() {
  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">Hakkımızda</span>
        <h1 className="font-display mt-4 max-w-2xl text-[clamp(2.75rem,6.5vw,5.25rem)] font-semibold leading-[1.05]">
          Yaratıcılığı Stratejiyle Buluşturuyoruz
        </h1>

        <div className="mt-14 grid gap-12 lg:grid-cols-2">
          <div className="space-y-5 text-white/70">
            <p>
              Proces Media; tasarım, video prodüksiyonu, sosyal medya ve dijital reklam alanlarında
              yaratıcı çözümler sunan bir medya ajansıdır.
            </p>
            <p>
              Her projeye özgün bir bakış açısıyla yaklaşarak markaların dijital dünyada güçlü ve
              sürdürülebilir bir kimlik oluşturmasına yardımcı oluyoruz.
            </p>
            <p>
              Tasarımdan kurguya, reklam yönetiminden içerik planlamasına kadar tüm süreci şeffaf bir
              iletişimle, markanızın hedeflerine odaklanarak yürütüyoruz.
            </p>
          </div>

          <div className="card grid grid-cols-2 gap-8 p-10 sm:grid-cols-3">
            <StatCounter value={40} suffix="+" label="Mutlu Müşteri" color="accent" />
            <StatCounter value={99} suffix="%" label="Destek Memnuniyeti" color="brand" />
            <StatCounter value={3} suffix="+" label="Yıllık Deneyim" color="accent" />
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
