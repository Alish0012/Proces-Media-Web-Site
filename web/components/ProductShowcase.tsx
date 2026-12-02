'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import type { Product } from './ProductCard';

export default function ProductShowcase({ products }: { products: Product[] }) {
  return (
    <div className="divide-y divide-white/10">
      {products.map((product, i) => (
        <motion.div
          key={product.id}
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="grid items-center gap-10 py-16 lg:grid-cols-2 lg:gap-16"
        >
          <div className={i % 2 === 1 ? 'lg:order-2' : undefined}>
            <span className="section-label">{String(i + 1).padStart(2, '0')}</span>
            <h3 className="font-display mt-4 text-4xl font-semibold sm:text-5xl">{product.name}</h3>
            <p className="mt-4 max-w-md text-white/60">{product.description}</p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <span className="text-lg font-medium text-paper">
                {product.is_subscription
                  ? `${Number(product.monthly_price).toLocaleString('tr-TR')} ${product.currency} /ay`
                  : `${Number(product.price).toLocaleString('tr-TR')} ${product.currency}`}
              </span>
              <Link href={`/urunler/${product.slug}`} className="text-sm font-medium text-accent-500 hover:text-accent-400">
                Ürünü İncele →
              </Link>
            </div>
          </div>

          <div
            className={`relative aspect-video overflow-hidden rounded-2xl bg-surface-card ${
              i % 2 === 1 ? 'lg:order-1' : ''
            }`}
          >
            {product.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.image_url}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-5xl">🧩</div>
            )}
          </div>
        </motion.div>
      ))}
    </div>
  );
}
