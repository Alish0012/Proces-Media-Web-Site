import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'İletişim',
  description: 'Projenizi bizimle paylaşın, markanız için en doğru çözümleri birlikte geliştirelim.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
