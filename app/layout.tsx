import {StorefrontCatalogProvider} from '@/components/cart/cart-provider';
import {getStorefrontCatalog} from '@/lib/catalog/storefront';
import {listPublicCategories} from '@/lib/server/catalog/categories';
import './commerce.css';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import './globals.css';
import './sale-pricing.css';
import { DatePickerOnClick } from '@/components/site/date-picker-on-click';
import { GoogleAnalytics } from '@/components/site/google-analytics';
import { analyticsEnabled } from '@/lib/analytics';
import { PageMotion } from '@/components/site/page-motion';
import { WhatsAppFloat } from '@/components/site/whatsapp-float';
import { OG_IMAGE_ALT, OG_IMAGE_HEIGHT, OG_IMAGE_PATH, OG_IMAGE_WIDTH, SEO_ORIGIN, isSeoStagingHost } from '@/lib/seo';
import { contact } from '@/lib/contact';

export const dynamic = 'force-dynamic';

const defaultTitle = 'TouchTel – Fix Your Phone | Phones, Computers & Repairs';
const defaultDescription =
  'Discover phones, computers and accessories at TouchTel – Fix Your Phone. Expert device repairs, quality parts and friendly local service in Scarborough.';

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get('host');
  const staging = isSeoStagingHost(host);
  return {
    metadataBase: new URL(SEO_ORIGIN),
    title: defaultTitle,
    description: defaultDescription,
    verification: {
      google: '-6B7TCIiVp3YaHCuK0GX6qxLrExgk_94Qp--QqZY5qc',
    },
    robots: staging
      ? { index: false, follow: false }
      : { index: true, follow: true },
    openGraph: {
      type: 'website',
      locale: 'en_CA',
      url: SEO_ORIGIN,
      siteName: contact.businessName,
      title: defaultTitle,
      description: defaultDescription,
      images: [{ url: OG_IMAGE_PATH, width: OG_IMAGE_WIDTH, height: OG_IMAGE_HEIGHT, alt: OG_IMAGE_ALT }],
    },
    twitter: {
      card: 'summary_large_image',
      title: defaultTitle,
      description: defaultDescription,
      images: [OG_IMAGE_PATH],
    },
  };
}

export default async function RootLayout({ children }: Readonly<{
    children: React.ReactNode;
}>) {
  const [catalog, categories] = await Promise.all([getStorefrontCatalog(), listPublicCategories().catch(() => [])]);
  return (
    <html lang="en-CA">
      <body>
        <StorefrontCatalogProvider catalog={catalog} categories={categories}>{children}</StorefrontCatalogProvider>
        <WhatsAppFloat />
        <PageMotion />
        <DatePickerOnClick />
        <GoogleAnalytics enabled={analyticsEnabled()} />
      </body>
    </html>
  );
}
