import { NextResponse } from 'next/server';
import { adminRequestOriginAllowed } from '@/lib/server/admin/request-origin';
import { catalogPost } from '@/lib/server/catalog/http';
import { CatalogError } from '@/lib/server/catalog/errors';
import { getDb } from '@/db';
import { storeSettings } from '@/db/schema';

function cents(value: FormDataEntryValue | null) {
  const amount = String(value ?? '').trim();
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(amount)) throw new CatalogError('invalid-delivery', '/admin/settings');
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
}

export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  return catalogPost(request, 'catalog', async (_adminId, form) => {
    const settings = { freeShippingThresholdCents: cents(form.get('freeShippingThreshold')),
      deliveryFeeCents: cents(form.get('deliveryFee')), deliveryRuleEnabled: form.get('deliveryRuleEnabled') === 'on' };
    await getDb().insert(storeSettings).values({ id: 1, ...settings }).onDuplicateKeyUpdate({ set: settings });
    return '/admin/settings?section=delivery';
  });
}
