import { NextResponse } from 'next/server';
import { adminRequestOriginAllowed } from '@/lib/server/admin/request-origin';
import { catalogPost } from '@/lib/server/catalog/http';
import { CatalogError } from '@/lib/server/catalog/errors';
import { parseTaxRate } from '@/lib/catalog/tax';
import { getDb } from '@/db';
import { storeSettings } from '@/db/schema';
export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  return catalogPost(request, 'catalog', async (_adminId, form) => {
    let rate: number;
    try { rate = parseTaxRate(form.get('defaultTaxRate')); }
    catch { throw new CatalogError('invalid-tax', '/admin/settings'); }
    await getDb().insert(storeSettings).values({ id: 1, defaultTaxRate: rate }).onDuplicateKeyUpdate({ set: { defaultTaxRate: rate } });
    return '/admin/settings';
  });
}
