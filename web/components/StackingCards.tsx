'use client';

import { motion, useReducedMotion } from 'framer-motion';

const items = [
  {
    number: '01',
    lead: 'Yaratıcı',
    emphasis: 'düşünüyoruz.',
    body: 'Her proje, markanıza özel bir fikir ve görsel dille başlar.',
    tag: 'Özgün tasarım',
  },
  {
    number: '02',
    lead: 'Stratejik',
    emphasis: 'ilerliyoruz.',
    body: 'İçeriklerinizi hedef kitlenize ve marka hedeflerinize göre planlıyoruz.',
    tag: 'Hedef odaklı',
  },
  {
    number: '03',
    lead: 'Şeffaf',
    emphasis: 'çalışıyoruz.',
    body: 'Süreç boyunca sizi bilgilendiriyor, geri bildirimlerinizle birlikte ilerliyoruz.',
    tag: 'Düzenli iletişim',
  },
];

export default function StackingCards() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="relative">
      {items.map((item, i) => (
        <motion.div
          key={item.number}
          initial={reduceMotion ? undefined : { opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.5 }}
          className="stack-card mb-6"
          style={{ top: `${6 + i * 1.25}rem` }}
        >
          <span className="text-sm text-white/30">{item.number}</span>
          <h3 className="font-display mt-6 text-4xl font-semibold leading-tight sm:text-6xl">
            <span className="text-white/40">{item.lead} </span>
            <span className="text-paper">{item.emphasis}</span>
          </h3>
          <p className="mt-6 max-w-md text-white/50">{item.body}</p>
          <div className="mt-8 border-t border-white/10 pt-4">
            <span className="text-xs font-medium uppercase tracking-[0.15em] text-accent-500">
              {item.tag}
            </span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}
