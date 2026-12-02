'use client';

import Link from 'next/link';
import type { Product } from './ProductCard';

export default function WorkCarousel({ products }: { products: Product[] }) {
  if (products.length === 0) return null;

  return (
    <div className="relative mt-6 [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
      <div className="no-scrollbar flex snap-x snap-mandatory gap-5 overflow-x-auto px-6 pb-2">
        {products.map((product) => (
          <Link
            key={product.id}
            href={`/urunler/${product.slug}`}
            className="group relative aspect-[4/3] w-[78vw] flex-none snap-center overflow-hidden rounded-2xl bg-surface-card sm:w-[34vw] lg:w-[26rem]"
          >
            {product.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.image_url}
                alt={product.name}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-5xl">🧩</div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-5">
              <p className="font-display font-semibold text-paper">{product.name}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
