'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import PageTransition from '@/components/PageTransition';
import { apiFetch } from '@/lib/api';
import {
  PortfolioCategory,
  PortfolioItem,
  effectiveType,
  embedUrl,
  instagramEmbed,
  instagramPreview,
  itemThumb,
  portfolioCategories,
} from '@/lib/portfolio';

// Instagram gömme görünümünde görselin üstündeki profil satırının yüksekliği (px).
const INSTAGRAM_HEADER = 54;

function InstagramIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Card({ item, onOpen }: { item: PortfolioItem; onOpen: () => void }) {
  const type = effectiveType(item);
  const thumb = itemThumb(item);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className="card group block cursor-pointer text-left"
    >
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-black/40 ${
          type === 'instagram' && !thumb ? 'aspect-[4/5]' : 'aspect-video'
        }`}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt={item.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : type === 'instagram' && instagramPreview(item.media_url) ? (
          // Kapak yüklenmediyse gönderinin ilk sayfası Instagram'ın kendi gömme görünümüyle
          // gösterilir; üstteki profil satırı kırpılır. Çerçeve yüksekliği karta eşit tutulur,
          // yoksa Instagram içeriği dikeyde ortalayıp görseli kaydırıyor. Gönderinin ‹ › okları
          // tıklanabilir kalsın diye yalnızca sağ/sol kenarın ortası serbest; kartın geri kalanına
          // tıklamak (Instagram'a gitmek yerine) büyük önizlemeyi açar.
          <span className="absolute inset-0 overflow-hidden bg-white">
            <iframe
              src={instagramPreview(item.media_url)!}
              title={item.title}
              loading="lazy"
              scrolling="no"
              tabIndex={-1}
              className="absolute left-0 w-full border-0"
              style={{ top: -INSTAGRAM_HEADER, height: `calc(100% + ${INSTAGRAM_HEADER}px)` }}
            />
            <span className="absolute inset-y-0 left-12 right-12" />
            <span className="absolute left-0 top-0 h-[42%] w-12" />
            <span className="absolute bottom-0 left-0 h-[42%] w-12" />
            <span className="absolute right-0 top-0 h-[42%] w-12" />
            <span className="absolute bottom-0 right-0 h-[42%] w-12" />
          </span>
        ) : (
          <span className="text-4xl">🎬</span>
        )}
        {type === 'video' && (
          <span className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-accent-500/90 text-xl text-white">▶</span>
        )}
        {type === 'gallery' && item.gallery.length > 1 && (
          <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white">⧉ {item.gallery.length}</span>
        )}
        {type === 'instagram' && (
          <span className="absolute right-3 top-3 rounded-full bg-black/70 p-1.5 text-white">
            <InstagramIcon className="h-4 w-4" />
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
    </div>
  );
}

// Kaydırmalı görseller: oklar, klavye ve parmakla kaydırma.
function Gallery({ images, title }: { images: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(images.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div>
      <div className="relative">
        <div
          ref={track}
          onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-black [scrollbar-width:none]"
        >
          {images.map((src, i) => (
            <div key={src + i} className="flex w-full shrink-0 snap-center items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`${title} ${i + 1}`} className="max-h-[75vh] w-auto object-contain" />
            </div>
          ))}
        </div>
        {images.length > 1 && (
          <>
            <button
              onClick={() => go(index - 1)}
              disabled={index === 0}
              className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-2xl text-white disabled:opacity-0"
              aria-label="Önceki"
            >
              ‹
            </button>
            <button
              onClick={() => go(index + 1)}
              disabled={index === images.length - 1}
              className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-2xl text-white disabled:opacity-0"
              aria-label="Sonraki"
            >
              ›
            </button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5">
          {images.map((_, i) => (
            <button
              key={i}
              onClick={() => go(i)}
              className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-accent-500' : 'w-1.5 bg-white/30'}`}
              aria-label={`${i + 1}. görsel`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Viewer({ item }: { item: PortfolioItem }) {
  const type = effectiveType(item);
  if (type === 'gallery') return <Gallery images={item.gallery} title={item.title} />;
  if (type === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.media_url} alt={item.title} className="max-h-[80vh] w-full rounded-2xl object-contain" />;
  }
  if (type === 'instagram') {
    const src = instagramEmbed(item.media_url);
    return (
      <div className="flex flex-col items-center gap-3">
        {src && (
          <iframe
            src={src}
            title={item.title}
            allow="encrypted-media"
            className="h-[min(78vh,760px)] w-full max-w-[480px] rounded-2xl bg-white"
          />
        )}
        <a href={item.media_url} target="_blank" rel="noopener noreferrer" className="text-sm text-white/60 hover:text-white">
          Instagram&apos;da aç ↗
        </a>
      </div>
    );
  }
  const embed = embedUrl(item.media_url);
  return embed ? (
    <iframe
      src={embed}
      title={item.title}
      allow="autoplay; fullscreen; picture-in-picture"
      allowFullScreen
      className="aspect-video w-full rounded-2xl"
    />
  ) : (
    <video src={item.media_url} controls autoPlay className="max-h-[80vh] w-full rounded-2xl" />
  );
}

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

  const list = items || [];
  const visible = list.filter((i) => i.category === filter);
  // "Tümü": her kategori kendi başlığı altında ayrı gösterilir.
  const groups = portfolioCategories
    .map((c) => ({ ...c, items: list.filter((i) => i.category === c.value) }))
    .filter((g) => g.items.length > 0);

  const grid = (arr: PortfolioItem[]) => (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {arr.map((item) => (
        <Card key={item.id} item={item} onOpen={() => setActive(item)} />
      ))}
    </div>
  );

  return (
    <PageTransition>
      <section className="container-page py-24">
        <span className="section-label">Portföy</span>
        <h1 className="font-display mt-4 max-w-2xl text-[clamp(2.75rem,6.5vw,5.25rem)] font-semibold leading-[1.05]">
          Çalışmalarımız
        </h1>
        <p className="mt-4 max-w-xl text-white/60">Yaratıcılığımızı ve deneyimimizi yansıtan projelerimizi keşfedin.</p>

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

        {items && (filter === 'all' ? groups.length === 0 : visible.length === 0) && (
          <p className="mt-14 text-white/50">Bu kategorideki çalışmalarımız yakında burada olacak.</p>
        )}

        {filter === 'all' ? (
          <div className="mt-12 space-y-16">
            {groups.map((g) => (
              <div key={g.value}>
                <div className="mb-6 flex items-end justify-between gap-4 border-b border-white/10 pb-3">
                  <h2 className="font-display text-2xl font-semibold text-paper">{g.label}</h2>
                  {g.items.length > 3 && (
                    <button onClick={() => setFilter(g.value)} className="text-sm text-accent-400 hover:text-accent-300">
                      Tümünü gör ({g.items.length}) →
                    </button>
                  )}
                </div>
                {grid(g.items.slice(0, 6))}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-10">{grid(visible)}</div>
        )}
      </section>

      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActive(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/85 p-4"
          >
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl">
              <div className="mb-3 flex items-center justify-between">
                <p className="font-display font-semibold text-paper">{active.title}</p>
                <button onClick={() => setActive(null)} className="text-white/60 hover:text-white" aria-label="Kapat">
                  ✕
                </button>
              </div>
              <Viewer item={active} />
              {active.description && <p className="mt-3 text-sm text-white/60">{active.description}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PageTransition>
  );
}
