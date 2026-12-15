import { catalogPost } from '@/lib/server/catalog/http';
import { adminRequestOriginAllowed } from '@/lib/server/admin/request-origin';
import { saveVoucher } from '@/lib/server/vouchers';
import { NextResponse } from 'next/server';
export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  return catalogPost(request, 'catalog', saveVoucher);
}
