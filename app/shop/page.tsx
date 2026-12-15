import { ShopPage } from '@/components/shop/shop-page';
import { JsonLd } from '@/components/site/json-ld';
import { getStorefrontCatalog } from '@/lib/catalog/storefront';
import { breadcrumbListJsonLd } from '@/lib/schema';
import { publicPageMetadata } from '@/lib/seo';
import type { Metadata } from 'next';
import './shop.css';

export const dynamic = 'force-dynamic';

/** Keep canonical at /shop even when filter query strings are present. */
export const metadata: Metadata = publicPageMetadata({
  title: 'Used Phones & Laptops for Sale in Scarborough | TouchTel',
  description:
    'Shop tested used iPhones, Samsung phones, MacBooks & laptops in Scarborough. 30-day warranty on used devices. Free local pickup.',
  pathname: '/shop',
});

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (typeof value === 'string') search.set(key, value);
  return (
    <>
      <JsonLd
        data={breadcrumbListJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' },
        ])}
      />
      <ShopPage products={await getStorefrontCatalog()} initialSearch={search.toString()} />
    </>
  );
}
