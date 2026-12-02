'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import Magnetic from './Magnetic';

export default function AnimatedHero() {
  const reduceMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reduceMotion) return;
    // Bazı tarayıcılar autoplay'i yalnızca muted DOM özelliği JS ile de
    // açıkça set edilmişse (sadece JSX attribute'u yetmiyor) kabul ediyor.
    video.muted = true;
    video.play().catch(() => {});
  }, [reduceMotion]);

  return (
    <section className="relative overflow-hidden pb-16 pt-40 text-center sm:pt-48">
      <div className="absolute inset-0 z-0">
        {!reduceMotion && (
          <video
            ref={videoRef}
            autoPlay
            muted
            loop
            playsInline
            className="h-full w-full object-cover opacity-70"
          >
            <source src="/hero-background.mp4" type="video/mp4" />
          </video>
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-surface/10 via-surface/30 to-surface" />
      </div>

      <div className="container-page relative z-10 flex flex-col items-center">
        <motion.span
          initial={reduceMotion ? undefined : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="section-label"
        >
          Proces Media — Dijital Medya Ajansı
        </motion.span>

        <h1 className="font-display mt-8 max-w-4xl text-[clamp(2.5rem,6vw,5.5rem)] font-semibold leading-[1.02] tracking-tight">
          <motion.span
            initial={reduceMotion ? undefined : { opacity: 0, y: 28, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.7, delay: 0.1, ease: 'easeOut' }}
            className="block"
          >
            Markanızın Dijital Dünyadaki
          </motion.span>
          <motion.span
            initial={reduceMotion ? undefined : { opacity: 0, y: 28, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.7, delay: 0.22, ease: 'easeOut' }}
            className="block"
          >
            Gücünü <span className="text-accent-500">Birlikte Oluşturalım.</span>
          </motion.span>
        </h1>

        <motion.p
          initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="mt-8 max-w-lg text-lg leading-relaxed text-white/60"
        >
          Proces Media olarak yaratıcı tasarımlar, profesyonel video prodüksiyonu ve stratejik
          dijital medya çözümleriyle markanızı bir adım öne taşıyoruz.
        </motion.p>

        <motion.div
          initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.52 }}
          className="mt-10 flex flex-wrap items-center justify-center gap-4"
        >
          <Magnetic>
            <Link href="/hizmetlerimiz" className="btn-noir">
              Hizmetlerimizi Keşfet
            </Link>
          </Magnetic>
          <Magnetic strength={0.2}>
            <Link href="/dilek-ve-oneri" className="btn-noir-outline">
              Bizimle İletişime Geç
            </Link>
          </Magnetic>
        </motion.div>
      </div>
    </section>
  );
}
