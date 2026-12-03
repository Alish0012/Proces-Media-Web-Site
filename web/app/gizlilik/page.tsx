import Link from 'next/link';
import PageTransition from '@/components/PageTransition';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Gizlilik Politikası',
  description: 'Proces Media web sitesi ve Müşteri Paneli kişisel verilerin işlenmesi ve gizlilik politikası.',
};

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: 'Hangi verileri topluyoruz?',
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>Hesap bilgileri: ad soyad, e-posta adresi ve şifrenizin geri çevrilemez (hash) hali.</li>
        <li>Müşteri Paneli&apos;ne yüklediğiniz dosyalar (video, fotoğraf, belge) ve bunların adı, boyutu, yüklenme tarihi.</li>
        <li>Yükleme izni isterken yazdığınız not ve paneldeki işlem kayıtları (yükleme, silme).</li>
        <li>İletişim formu üzerinden gönderdiğiniz mesajlar.</li>
      </ul>
    ),
  },
  {
    title: 'Verileri ne için kullanıyoruz?',
    body: (
      <p>
        Verilerinizi yalnızca size hizmet vermek için kullanırız: hesabınızı yönetmek, yüklediğiniz ham
        materyalle sizin için içerik üretmek, size bildirim e-postaları (onay, şifre sıfırlama) göndermek ve
        talebinize yanıt vermek. Verilerinizi satmayız, reklam amacıyla üçüncü kişilerle paylaşmayız.
      </p>
    ),
  },
  {
    title: 'Dosyalarınız nerede saklanıyor?',
    body: (
      <p>
        Müşteri Paneli&apos;ne yüklediğiniz dosyalar Proces Media&apos;nın Google Drive hesabında, size ayrılmış
        bir klasörde saklanır. Panel, Google Drive&apos;a yalnızca kendi oluşturduğu bu klasörler üzerinden erişir.
        Dosyalarınızı yalnızca siz ve Proces Media ekibi görebilir; başka müşteriler göremez. Hesap ve panel
        kayıtları sunucu sağlayıcımızın (Railway) veritabanında, e-postalar Resend üzerinden gönderilir.
      </p>
    ),
  },
  {
    title: 'Google kullanıcı verileri',
    body: (
      <p>
        Panel, Google API&apos;lerinden alınan bilgileri Google API Hizmetleri Kullanıcı Verileri Politikası&apos;na
        (Sınırlı Kullanım şartları dahil) uygun şekilde kullanır. Google Drive erişimi yalnızca Proces Media&apos;nın
        kendi hesabı için ve yalnızca müşteri dosyalarını saklamak amacıyla kullanılır.
      </p>
    ),
  },
  {
    title: 'Ne kadar süre saklıyoruz?',
    body: (
      <p>
        Dosyalarınız siz veya biz silene kadar panelde kalır. Silinen dosyalar 30 gün çöp kutusunda tutulur, sonra
        kalıcı olarak silinir. Hesabınızı silmemizi istediğinizde hesap bilgileriniz ve dosyalarınız silinir;
        yasal saklama yükümlülüğü olan kayıtlar bu süre boyunca saklanır.
      </p>
    ),
  },
  {
    title: 'Haklarınız (KVKK)',
    body: (
      <p>
        6698 sayılı Kişisel Verilerin Korunması Kanunu&apos;nun 11. maddesi kapsamında verilerinizin işlenip
        işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme
        haklarına sahipsiniz. Talepleriniz için{' '}
        <Link href="/dilek-ve-oneri" className="text-paper underline underline-offset-4">
          iletişim sayfamızdan
        </Link>{' '}
        bize yazabilirsiniz.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">Yasal</span>
        <h1 className="font-display mt-4 text-4xl font-semibold sm:text-5xl">Gizlilik Politikası</h1>
        <p className="mt-4 text-sm text-white/40">Son güncelleme: 3 Aralık 2026</p>
        <div className="mt-12 max-w-3xl space-y-10 text-white/70">
          {sections.map((s) => (
            <div key={s.title}>
              <h2 className="font-display text-xl font-semibold text-paper">{s.title}</h2>
              <div className="mt-3 leading-relaxed">{s.body}</div>
            </div>
          ))}
        </div>
      </section>
    </PageTransition>
  );
}
