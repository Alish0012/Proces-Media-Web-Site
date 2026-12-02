/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  // Ürün/eklenti satışı geçici olarak kapalı: sayfalar silinmedi, yalnızca yönlendiriliyor.
  // Yeniden açmak için bu bloğu kaldırmak yeterli.
  async redirects() {
    return ['/urunler', '/urunler/:slug*', '/hesabim/urunlerim'].map((source) => ({
      source,
      destination: '/hizmetlerimiz',
      permanent: false,
    }));
  },
};

module.exports = nextConfig;
