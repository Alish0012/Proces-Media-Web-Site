export type Service = {
  slug: string;
  title: string;
  description: string;
  icon: string;
};

export const services: Service[] = [
  {
    slug: 'tasarim',
    title: 'Tasarım',
    description: 'Markanızın kimliğini yansıtan, özgün ve dikkat çekici görsel tasarımlar hazırlıyoruz.',
    icon: '🎨',
  },
  {
    slug: 'yayinci',
    title: 'Yayıncı Tasarımları',
    description: 'Yayıncılar ve içerik üreticileri için özgün overlay, panel, emote ve yayın kimliği tasarımları oluşturuyoruz.',
    icon: '🎮',
  },
  {
    slug: 'video',
    title: 'Video Edit & Kurgu',
    description: 'Videolarınızı profesyonel kurgu, renk düzenleme ve dinamik görsel anlatımla etkileyici içeriklere dönüştürüyoruz.',
    icon: '🎬',
  },
  {
    slug: 'reklam',
    title: 'Reklam Yönetimi',
    description: 'Hedef kitlenize ulaşmanızı sağlayan, veriye dayalı dijital reklam stratejileri geliştiriyoruz.',
    icon: '📈',
  },
  {
    slug: 'sosyal-medya',
    title: 'Sosyal Medya Yönetimi',
    description: 'Markanızın dijital varlığını güçlendiren, düzenli ve profesyonel sosyal medya yönetimi sağlıyoruz.',
    icon: '📱',
  },
  {
    slug: 'icerik',
    title: 'İçerik Planlaması',
    description: 'Hedef kitlenize uygun, stratejik ve sürdürülebilir içerik planları hazırlıyoruz.',
    icon: '🗓️',
  },
];
