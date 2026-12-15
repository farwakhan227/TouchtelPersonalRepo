import { sendTextEmail } from "@/lib/server/mail";

export async function sendAdminEmail(to: string, subject: string, text: string) {
  return sendTextEmail(to, subject, text);
}
