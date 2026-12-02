'use client';

import { useRef } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';

function FadeItem({ label, meta }: { label: string; meta?: string }) {
  const ref = useRef(null);
  const active = useInView(ref, { margin: '-46% 0px -46% 0px' });
  const reduceMotion = useReducedMotion();

  return (
    <div ref={ref} className="flex items-center gap-4 py-2.5">
      <motion.span
        animate={{ opacity: reduceMotion ? 1 : active ? 1 : 0 }}
        className="text-accent-500"
      >
        →
      </motion.span>
      <motion.span
        animate={{
          opacity: reduceMotion ? 1 : active ? 1 : 0.25,
          scale: reduceMotion ? 1 : active ? 1 : 0.96,
        }}
        style={{ transformOrigin: 'left center' }}
        className="fade-list-item text-paper"
      >
        {label}
      </motion.span>
      {meta && <span className="text-xs text-white/30">{meta}</span>}
    </div>
  );
}

export default function FadeList({
  title,
  items,
}: {
  title: string;
  items: { label: string; meta?: string }[];
}) {
  return (
    <div>
      <p className="section-label">{title}</p>
      <div className="mt-6">
        {items.map((item) => (
          <FadeItem key={item.label} label={item.label} meta={item.meta} />
        ))}
      </div>
    </div>
  );
}
