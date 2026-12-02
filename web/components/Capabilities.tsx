'use client';

import { motion } from 'framer-motion';

const capabilities = [
  'Tasarım',
  'Yayıncı Tasarımları',
  'Video Edit & Kurgu',
  'Reklam Yönetimi',
  'Sosyal Medya Yönetimi',
  'İçerik Planlaması',
];

export default function Capabilities() {
  return (
    <div>
      {capabilities.map((title, i) => (
        <motion.div
          key={title}
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.5, delay: i * 0.06 }}
        >
          <h3 className="font-display text-5xl font-semibold leading-[1.1] sm:text-7xl">
            {title}
            <span className="text-accent-500">
              {i === capabilities.length - 1 ? '.' : ','}
            </span>
          </h3>
        </motion.div>
      ))}
    </div>
  );
}
