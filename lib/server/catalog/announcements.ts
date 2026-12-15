import { getDb } from '@/db';
import { announcementSettings } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { parseAnnouncementMessages } from '@/lib/announcements';
export async function announcementMessages() {
  const [settings] = await getDb().select().from(announcementSettings).where(eq(announcementSettings.id, 1)).limit(1);
  return settings ? parseAnnouncementMessages(JSON.parse(settings.messages)) : [];
}
