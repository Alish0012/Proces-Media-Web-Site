import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Portföy',
  description: 'Video edit, tasarım ve yayıncı tasarımları alanındaki çalışmalarımızı keşfedin.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
