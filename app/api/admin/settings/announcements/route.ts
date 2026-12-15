import { NextResponse } from 'next/server';
import { adminRequestOriginAllowed } from '@/lib/server/admin/request-origin';
import { catalogPost } from '@/lib/server/catalog/http';
import { CatalogError } from '@/lib/server/catalog/errors';
import { getDb } from '@/db';
import { announcementSettings } from '@/db/schema';
import { parseAnnouncementMessages } from '@/lib/announcements';
export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  return catalogPost(request, 'catalog', async (_adminId, form) => {
    let messages: string;
    try { messages = JSON.stringify(parseAnnouncementMessages(JSON.parse(String(form.get('messages'))))); }
    catch { throw new CatalogError('invalid-announcements', '/admin/settings'); }
    await getDb().insert(announcementSettings).values({ id: 1, messages }).onDuplicateKeyUpdate({ set: { messages } });
    return '/admin/settings?section=announcements';
  });
}
