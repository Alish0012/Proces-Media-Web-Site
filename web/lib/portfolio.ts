export type PortfolioCategory = 'video' | 'tasarim' | 'yayinci';

export type PortfolioItem = {
  id: number;
  category: PortfolioCategory;
  title: string;
  description: string;
  media_type: 'image' | 'video';
  media_url: string;
  thumbnail_url: string | null;
  sort_order: number;
};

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
