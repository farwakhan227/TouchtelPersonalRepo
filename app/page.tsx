import type { Metadata } from 'next';
import { HomePage } from '@/components/home/home-page';
import { HomeLocalBlocks } from '@/components/home/home-local-blocks';
import { MobileShopLanding } from '@/components/home/mobile-shop-landing';
import { JsonLd } from '@/components/site/json-ld';
import { getFeaturedStorefrontProducts } from '@/lib/catalog/storefront';
import { electronicsStoreJsonLd } from '@/lib/schema';
import { publicPageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'Cell Phone & Laptop Repair in Scarborough | TouchTel',
  description:
    'Fast phone, laptop & MacBook repair in Scarborough. Free diagnosis, 90-day repair warranty, plus used phones & laptops. Visit us on Steeles Ave E.',
  pathname: '/',
});

export default async function Home() {
  return (
    <>
      <JsonLd data={electronicsStoreJsonLd()} />
      <MobileShopLanding />
      <HomePage products={await getFeaturedStorefrontProducts()}>
        <HomeLocalBlocks />
      </HomePage>
    </>
  );
}
