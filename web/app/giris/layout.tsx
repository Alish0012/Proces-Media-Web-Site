import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Giriş',
  description: 'Proces Media hesabınıza giriş yapın.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
