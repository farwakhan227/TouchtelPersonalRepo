import { activeWelcomeVoucher } from '@/lib/server/vouchers';
import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return NextResponse.json({ voucher: await activeWelcomeVoucher(), serverTime: Date.now() }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
