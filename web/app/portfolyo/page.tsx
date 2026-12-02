'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import PageTransition from '@/components/PageTransition';
import { apiFetch } from '@/lib/api';
import { PortfolioCategory, PortfolioItem, embedUrl, portfolioCategories, youtubeThumb } from '@/lib/portfolio';

export default function PortfolioPage() {
  const [items, setItems] = useState<PortfolioItem[] | null>(null);
  const [filter, setFilter] = useState<PortfolioCategory | 'all'>('all');
  const [active, setActive] = useState<PortfolioItem | null>(null);

  useEffect(() => {
    apiFetch<{ items: PortfolioItem[] }>('/api/portfolio')
      .then((d) => setItems(d.items))
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setActive(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const visible = (items || []).filter((i) => filter === 'all' || i.category === filter);

  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">Portföy</span>
        <h1 className="font-display mt-4 max-w-2xl text-[clamp(2.75rem,6.5vw,5.25rem)] font-semibold leading-[1.05]">
          Çalışmalarımız
        </h1>
        <p className="mt-4 max-w-xl text-white/60">
          Yaratıcılığımızı ve deneyimimizi yansıtan projelerimizi keşfedin.
        </p>

        <div className="mt-10 flex flex-wrap gap-2">
          {[{ value: 'all' as const, label: 'Tümü' }, ...portfolioCategories].map((c) => (
            <button
              key={c.value}
              onClick={() => setFilter(c.value)}
              className={`rounded-full border px-4 py-2 text-sm transition ${
                filter === c.value
                  ? 'border-accent-500 bg-accent-500/15 text-white'
                  : 'border-white/15 text-white/60 hover:border-white/30'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {items && visible.length === 0 && (
          <p className="mt-14 text-white/50">Bu kategorideki çalışmalarımız yakında burada olacak.</p>
        )}

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => {
            const thumb =
              item.thumbnail_url || (item.media_type === 'image' ? item.media_url : youtubeThumb(item.media_url));
            return (
              <button key={item.id} onClick={() => setActive(item)} className="card group block text-left">
                <div className="relative flex aspect-video items-center justify-center bg-black/40">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt={item.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  ) : (
                    <span className="text-4xl">🎬</span>
                  )}
                  {item.media_type === 'video' && (
                    <span className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-accent-500/90 text-xl text-white">
                      ▶
                    </span>
                  )}
                </div>
                <div className="p-5">
                  <p className="text-xs uppercase tracking-[0.15em] text-white/40">
                    {portfolioCategories.find((c) => c.value === item.category)?.label}
                  </p>
                  <p className="font-display mt-1 font-semibold text-paper">{item.title}</p>
                  {item.description && <p className="mt-2 line-clamp-2 text-sm text-white/60">{item.description}</p>}
                  <span className="mt-4 inline-block text-sm text-accent-400">Projeyi İncele →</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActive(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
          >
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl">
              <div className="mb-3 flex items-center justify-between">
                <p className="font-display font-semibold text-paper">{active.title}</p>
                <button onClick={() => setActive(null)} className="text-white/60 hover:text-white" aria-label="Kapat">
                  ✕
                </button>
              </div>
              {active.media_type === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={active.media_url} alt={active.title} className="max-h-[80vh] w-full rounded-2xl object-contain" />
              ) : embedUrl(active.media_url) ? (
                <iframe
                  src={embedUrl(active.media_url)!}
                  title={active.title}
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                  className="aspect-video w-full rounded-2xl"
                />
              ) : (
                <video src={active.media_url} controls autoPlay className="max-h-[80vh] w-full rounded-2xl" />
              )}
              {active.description && <p className="mt-3 text-sm text-white/60">{active.description}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PageTransition>
  );
}
