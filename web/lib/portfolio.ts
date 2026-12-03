export type PortfolioCategory = 'video' | 'tasarim' | 'yayinci';

export type PortfolioItem = {
  id: number;
  category: PortfolioCategory;
  title: string;
  description: string;
  media_type: PortfolioMediaType;
  media_url: string;
  thumbnail_url: string | null;
  sort_order: number;
  gallery: string[];
};

export type PortfolioMediaType = 'image' | 'video' | 'instagram' | 'gallery';

export const mediaTypeLabel: Record<PortfolioMediaType, string> = {
  video: 'Video',
  image: 'Görsel',
  gallery: 'Kaydırmalı görseller',
  instagram: 'Instagram gönderisi',
};

const INSTAGRAM = /instagram\.com\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/i;

export const isInstagram = (url: string) => INSTAGRAM.test(url);

// Instagram gönderisinin gömülebilir adresi (kaydırmalı post da embed içinde kaydırılır).
export function instagramEmbed(url: string): string | null {
  const m = url.match(INSTAGRAM);
  if (!m) return null;
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/embed/captioned/`;
}

// Kart önizlemesi için açıklamasız gömme (yalnızca gönderinin ilk sayfası).
export function instagramPreview(url: string): string | null {
  const m = url.match(INSTAGRAM);
  if (!m) return null;
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/embed/`;
}

// Eski kayıtlarda Instagram bağlantısı "video" olarak girilmiş olabilir.
export function effectiveType(item: Pick<PortfolioItem, 'media_type' | 'media_url'>): PortfolioMediaType {
  if (item.media_type !== 'gallery' && isInstagram(item.media_url)) return 'instagram';
  return item.media_type;
}

export function itemThumb(item: PortfolioItem): string | null {
  if (item.thumbnail_url) return item.thumbnail_url;
  const t = effectiveType(item);
  if (t === 'image') return item.media_url;
  if (t === 'gallery') return item.gallery?.[0] || null;
  if (t === 'video') return youtubeThumb(item.media_url);
  return null;
}

export const portfolioCategories: { value: PortfolioCategory; label: string }[] = [
  { value: 'video', label: 'Video Edit' },
  { value: 'tasarim', label: 'Tasarım' },
  { value: 'yayinci', label: 'Yayıncı Tasarımları' },
];

// YouTube / Vimeo bağlantılarını gömülebilir adrese çevirir; diğerleri (mp4 vb.)
// doğrudan <video> ile oynatılır.
export function embedUrl(url: string): string | null {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1`;
  return null;
}

export function youtubeThumb(url: string): string | null {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return yt ? `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` : null;
}
