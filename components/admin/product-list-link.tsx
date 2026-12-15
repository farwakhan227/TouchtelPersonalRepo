'use client';

import Link from 'next/link';
import {useSyncExternalStore, type ComponentProps} from 'react';

export const PRODUCT_FILTER_KEY = 'admin-product-filters';
function subscribe(callback: () => void) {
  window.addEventListener('admin-product-filters', callback);
  return () => window.removeEventListener('admin-product-filters', callback);
}
function snapshot() {
  try {
    const search = sessionStorage.getItem(PRODUCT_FILTER_KEY);
    return `/admin/products${search ? `?${search}` : ''}`;
  } catch {return '/admin/products';}
}
export function ProductListLink(props: Omit<ComponentProps<typeof Link>, 'href'>) {
  const href = useSyncExternalStore(subscribe, snapshot, () => '/admin/products');
  return <Link {...props} href={href} />;
}
