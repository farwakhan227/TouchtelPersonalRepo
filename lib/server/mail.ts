import nodemailer from "nodemailer";
import { emailConfigProblems, emailDeliveryConfig } from "@/lib/server/payments/config";

import { contact } from "@/lib/contact";

const EMAIL_FOOTER = [
  "",
  `The ${contact.businessName} Team`,
  `Need help? Contact us at ${contact.email} or ${contact.phone}`,
].join("\n");

type MailError = {
  code?: string;
  command?: string;
  responseCode?: number;
  response?: string;
  message?: string;
};

export async function sendTextEmail(to: string, subject: string, text: string) {
  const delivery = emailDeliveryConfig();
  if (!delivery) {
    console.error("Email not configured:", emailConfigProblems().join(", ") || "unknown reason");
    return "not-configured" as const;
  }
  try {
    const transport = nodemailer.createTransport({
      host: delivery.host,
      port: delivery.port,
      secure: delivery.secure,
      auth: { user: delivery.user, pass: delivery.password },
      // Fail fast instead of hanging for minutes when the SMTP port is blocked.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await transport.sendMail({
      from: delivery.from,
      to,
      subject,
      text: `${text.trimEnd()}\n${EMAIL_FOOTER}\n`,
    });
    return "sent" as const;
  } catch (error) {
    // Safe to log: the SMTP server's reply never contains the password.
    const detail = (error ?? {}) as MailError;
    console.error("Email was not accepted", {
      host: delivery.host,
      port: delivery.port,
      code: detail.code,
      command: detail.command,
      responseCode: detail.responseCode,
      response: detail.response,
      message: detail.message,
    });
    return "failed" as const;
  }
}
