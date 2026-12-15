import { repairStatusLabels, type RepairStatus } from "@/lib/repairs/status";
import { sendTextEmail } from "@/lib/server/mail";
import { publicURL } from "@/lib/server/public-url";
import { SEO_ORIGIN } from "@/lib/seo";

export type RepairStatusNotice = {
  repairNumber: string;
  status: RepairStatus;
  customerEmail: string;
  customerVisibleNote: string | null;
};

export type RepairNoticeResult =
  | { delivered: true }
  | { delivered: false; reason: "not-configured" | "failed" | "skipped" };

function trackingUrl(repairNumber: string) {
  const path = `/track?id=${encodeURIComponent(repairNumber)}`;
  try {
    return publicURL(path).toString();
  } catch {
    return `${SEO_ORIGIN}${path}`;
  }
}

/**
 * Sends a repair status / booking confirmation email with a /track link.
 * Returns quietly when mail is not configured.
 */
export async function queueRepairStatusNotice(notice: RepairStatusNotice): Promise<RepairNoticeResult> {
  const email = notice.customerEmail.trim();
  if (!email) return { delivered: false, reason: "skipped" };

  const track = trackingUrl(notice.repairNumber);
  const statusLabel = repairStatusLabels[notice.status] ?? notice.status;
  const note = notice.customerVisibleNote?.trim()
    ? `\nNote from our team: ${notice.customerVisibleNote.trim()}\n`
    : "";

  const body =
    notice.status === "submitted"
      ? [
          "Hello,",
          "",
          `We received your repair request ${notice.repairNumber}.`,
          `Track your repair anytime: ${track}`,
          note.trimEnd(),
          "",
          "You can also open Track from the TouchTel website and enter this repair number.",
        ]
          .filter(Boolean)
          .join("\n")
      : [
          "Hello,",
          "",
          `Your repair ${notice.repairNumber} is now: ${statusLabel}.`,
          `Track your repair: ${track}`,
          note.trimEnd(),
        ]
          .filter(Boolean)
          .join("\n");

  const sent = await sendTextEmail(email, `TouchTel repair ${notice.repairNumber}`, body);
  if (sent === "sent") return { delivered: true };
  if (sent === "not-configured") return { delivered: false, reason: "not-configured" };
  return { delivered: false, reason: "failed" };
}
