import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getStorefrontCatalog } from '@/lib/catalog/storefront';
import { ProductView } from '@/components/product/product-view';
import { JsonLd } from '@/components/site/json-ld';
import { breadcrumbListJsonLd, productJsonLd } from '@/lib/schema';
import { publicPageMetadata } from '@/lib/seo';
import './product.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = (await getStorefrontCatalog()).find((item) => item.slug === slug);
  if (!product) return { title: 'Product not found' };
  const image = product.images.find((item) => item.url)?.url;
  return publicPageMetadata({
    title: product.name + ' | TouchTel — Fix Your Phone',
    description: product.name + ' — ' + product.detail + '. Explore product details at TouchTel.',
    pathname: `/product/${slug}`,
    image: image || undefined,
  });
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const catalog = await getStorefrontCatalog();
  const product = catalog.find((item) => item.slug === slug);
  if (!product) notFound();
  const related = catalog
    .filter((item) => item.id !== product.id)
    .sort((a, b) => Number(b.category === product.category) - Number(a.category === product.category))
    .slice(0, 4);

  return (
    <>
      <JsonLd data={productJsonLd(product)} />
      <JsonLd
        data={breadcrumbListJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' },
          { name: product.name, path: `/product/${product.slug}` },
        ])}
      />
      <ProductView key={product.id} product={product} related={related} />
    </>
  );
}
