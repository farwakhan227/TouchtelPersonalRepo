export function safeAdminInvitePreview(value: string | null | undefined) {
  if (!value || !value.startsWith("/admin/accept-invite?token=")) return null;
  try {
    const token = decodeURIComponent(value.slice("/admin/accept-invite?token=".length));
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
    return `/admin/accept-invite?token=${encodeURIComponent(token)}`;
  } catch {
    return null;
  }
}
