'use client';

import { motion, useReducedMotion } from 'framer-motion';

// Referans tasarımın "gölgesiz, düz yüzey" ilkesine uyarlanmış, çok sakin bir
// arka plan: parlayan/bulanık blob yok, sadece çok hafif ve yavaş bir vignette
// hareketi — sayfa tamamen düz görünmesin diye minimal bir yaşam belirtisi.
export default function AnimatedBackground() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-surface">
      <motion.div
        className="absolute inset-0 opacity-50"
        style={{
          background:
            'radial-gradient(ellipse 1000px 560px at 50% -10%, rgba(233,9,7,0.05), transparent 60%)',
        }}
        animate={reduceMotion ? undefined : { opacity: [0.4, 0.55, 0.4] }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div
        className="absolute inset-0 opacity-[0.025] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
