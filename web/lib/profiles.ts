export type Socials = Partial<Record<SocialPlatform, string>>;

export type PublicProfile = {
  id: number;
  name: string;
  avatar_url: string | null;
  bio: string;
  intro: string;
  socials: Socials;
};

export const socialPlatforms = [
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'twitch', label: 'Twitch' },
  { key: 'kick', label: 'Kick' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'x', label: 'X (Twitter)' },
  { key: 'website', label: 'Web Sitesi' },
] as const;

export type SocialPlatform = (typeof socialPlatforms)[number]['key'];

export function initials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
