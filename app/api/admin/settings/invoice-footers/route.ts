import { NextResponse } from 'next/server';
import { adminRequestOriginAllowed } from '@/lib/server/admin/request-origin';
import { catalogPost } from '@/lib/server/catalog/http';
import { CatalogError } from '@/lib/server/catalog/errors';
import { getDb } from '@/db';
import { storeSettings } from '@/db/schema';

const FOOTER_MAX_LENGTH = 300;

function footer(value: FormDataEntryValue | null) {
  const text = String(value ?? '').trim();
  if (text.length > FOOTER_MAX_LENGTH || /[\u0000-\u0008\u000B-\u001F\u007F]/.test(text)) {
    throw new CatalogError('invalid-footer', '/admin/settings');
  }
  return text || null;
}

export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  return catalogPost(request, 'catalog', async (_adminId, form) => {
    const settings = {
      salesInvoiceFooter: footer(form.get('salesInvoiceFooter')),
      repairInvoiceFooter: footer(form.get('repairInvoiceFooter')),
    };
    await getDb().insert(storeSettings).values({ id: 1, ...settings }).onDuplicateKeyUpdate({ set: settings });
    return '/admin/settings?section=invoice-footers';
  });
}
