import { NextResponse } from 'next/server';
import { announcementMessages } from '@/lib/server/catalog/announcements';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const messages = (await announcementMessages()).filter(message => message.enabled).map(message => message.text);
    return NextResponse.json({ messages }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    console.error('Announcement settings could not be loaded');
    return NextResponse.json({ error: 'Announcements unavailable.' }, { status: 503 });
  }
}
