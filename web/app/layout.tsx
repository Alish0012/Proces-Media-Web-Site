import type { Metadata } from 'next';
import { Space_Grotesk, Inter } from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import AnimatedBackground from '@/components/AnimatedBackground';
import ScrollProgress from '@/components/ScrollProgress';
import { AuthProvider } from '@/lib/auth-context';
import { CartProvider } from '@/lib/cart-context';
import AdminNotifier from '@/components/AdminNotifier';
import UploadDock from '@/components/UploadDock';
import { PromoAutoRedeem } from '@/components/PromoCodePanel';
import DownloadDock from '@/components/DownloadDock';
import { DownloadProvider } from '@/lib/download-context';
import { UploadProvider } from '@/lib/upload-context';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  weight: ['500', '600', '700'],
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

export const metadata: Metadata = {
  title: {
    default: 'Proces Media | Dijital Medya Ajansı',
    template: '%s | Proces Media',
  },
  description:
    'Proces Media; tasarım, yayıncı tasarımları, video edit ve kurgu, reklam yönetimi, sosyal medya yönetimi ve içerik planlaması hizmetleri sunan dijital medya ajansıdır.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${spaceGrotesk.variable} ${inter.variable}`}>
      <body>
        <AnimatedBackground />
        <ScrollProgress />
        <div className="relative z-10">
          <AuthProvider>
            <CartProvider>
              <UploadProvider>
              <DownloadProvider>
                <Navbar />
                <main className="min-h-[70vh]">{children}</main>
                <Footer />
                <AdminNotifier />
                {/* Sol alt köşe: yüklemeler ve indirmeler üst üste (açık pencerelerin de önünde) */}
                <div className="fixed bottom-5 left-5 z-[101] flex w-[min(380px,calc(100vw-2.5rem))] flex-col gap-3 empty:hidden">
                  <UploadDock />
                  <DownloadDock />
                </div>
                <PromoAutoRedeem />
              </DownloadProvider>
              </UploadProvider>
            </CartProvider>
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}
