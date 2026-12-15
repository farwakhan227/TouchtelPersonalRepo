'use client';

import type { PointerEvent } from 'react';
import { CatalogImage } from '@/components/catalog/catalog-image';
import type { StorefrontImage } from '@/lib/catalog/storefront-types';

/** Keep pointer movement local to the image, without re-rendering the page. */
export function ProductImageZoom({ image, label }: { image?: StorefrontImage; label: string }) {
  function followPointer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') return;
    const frame = event.currentTarget;
    const bounds = frame.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, (event.clientX - bounds.left) / bounds.width * 100));
    const y = Math.max(0, Math.min(100, (event.clientY - bounds.top) / bounds.height * 100));
    frame.style.setProperty('--zoom-x', x + '%');
    frame.style.setProperty('--zoom-y', y + '%');
    frame.dataset.zooming = 'true';
  }
  function reset(event: PointerEvent<HTMLDivElement>) {
    delete event.currentTarget.dataset.zooming;
  }
  return <div className="product-hover-zoom" onPointerEnter={followPointer} onPointerMove={followPointer} onPointerLeave={reset} onPointerCancel={reset}>
    <CatalogImage image={image} label={label} fit="meet" />
  </div>;
}
