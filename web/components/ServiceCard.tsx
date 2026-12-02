'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import type { Service } from '@/content/services';

export default function ServiceCard({ service, index = 0 }: { service: Service; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5, delay: index * 0.08 }}
      whileHover={{ y: -4 }}
      className="card flex flex-col p-8"
    >
      <span className="text-2xl">{service.icon}</span>
      <h3 className="font-display mt-5 text-xl font-semibold text-paper">{service.title}</h3>
      <p className="mt-3 flex-1 text-sm leading-relaxed text-white/60">{service.description}</p>
      <Link
        href={`/dilek-ve-oneri?hizmet=${service.slug}`}
        className="btn-noir-outline mt-6 self-start !px-5 !py-2.5 text-sm"
      >
        İletişime Geç
      </Link>
    </motion.div>
  );
}
