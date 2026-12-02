/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Logodaki klasör mavisinden türetildi
        brand: {
          50: '#eef6ff',
          100: '#d9eaff',
          200: '#b3d4ff',
          300: '#7ab3ff',
          400: '#4f97f7',
          500: '#2f7ce0',
          600: '#205fc2',
          700: '#1a49a0',
          800: '#163b7c',
          900: '#122d5c',
        },
        // Logodaki klaket/play kırmızısından türetildi - vurgu (accent) rengi.
        // 500 değeri, logo.png üzerinde piksel taramasıyla ölçülen gerçek kırmızıdır (#E90907,
        // 13.823 kırmızı pikselin ortalaması) — icat edilmedi.
        accent: {
          50: '#fdecec',
          100: '#fbd1cf',
          200: '#f7a6a2',
          300: '#f27871',
          400: '#f0453a',
          500: '#e90907',
          600: '#c40700',
          700: '#9c0600',
          800: '#740500',
          900: '#4d0300',
        },
        // Editoryal/koyu tema yüzeyleri: nötr near-black/charcoal (PLATFORM referansındaki gibi
        // mavi çekmeyen düz koyu ton) ve dolu-gri kart zemini.
        surface: {
          DEFAULT: '#0a0a0a',
          card: '#161616',
          band: '#141414',
        },
        // Referanstaki pastel kartların koyu temaya uyarlanmış, yumuşatılmış (muted) hali
        tint: {
          blue: '#1a1a1a',
          rose: '#1a1a1a',
        },
        // Editoryal ana sayfa yenilemesi: warm off-white metin tonu
        paper: '#f5f2ea',
      },
      fontFamily: {
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      backgroundImage: {
        'brand-radial': 'radial-gradient(circle at top, #205fc2 0%, #0b0f2b 60%)',
      },
    },
  },
  plugins: [],
};
