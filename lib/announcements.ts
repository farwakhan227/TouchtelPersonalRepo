export type AnnouncementMessage = { text: string; enabled: boolean };
export function parseAnnouncementMessages(value: unknown): AnnouncementMessage[] {
  if (!Array.isArray(value) || value.length > 30) throw new Error('Invalid announcements');
  return value.map(item => {
    if (!item || typeof item.text !== 'string' || typeof item.enabled !== 'boolean') throw new Error('Invalid announcement');
    const text = item.text.trim();
    if (!text || text.length > 300) throw new Error('Messages must contain 1–300 characters');
    return { text, enabled: item.enabled };
  });
}
