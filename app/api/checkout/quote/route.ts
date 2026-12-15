import { quoteVoucherCheckout } from '@/lib/server/orders/checkout';
import { OrderError } from '@/lib/server/orders/errors';
import { checkoutErrorMessage } from '@/lib/orders/messages';
import { NextResponse } from 'next/server';
export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: 'Invalid request.' }, { status: 400 }); }
  try { return NextResponse.json(await quoteVoucherCheckout(body), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) {
    if (error instanceof OrderError) return NextResponse.json({ error: error.code, message: checkoutErrorMessage(error.code) }, { status: 400 });
    return NextResponse.json({ error: 'unavailable', message: 'Prices could not be checked. Please try again.' }, { status: 503 });
  }
}
