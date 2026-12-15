import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { setGuestAccountPassword } from "@/lib/server/customers/guest-account-link";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const linkMessages: Record<string, string> = {
  invalid: "This link is not valid.",
  expired: "This link has expired.",
  used: "This link has already been used.",
};

export async function POST(request: Request) {
  try {
    const claim = await claimRateLimit("customer-activate", requestClientAddress(request));
    if (!claim) {
      return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
    }
    const body = (await request.json().catch(() => null)) as { token?: unknown; password?: unknown; confirmPassword?: unknown } | null;
    const result = await setGuestAccountPassword(String(body?.token ?? ""), body?.password, body?.confirmPassword);
    if (result.status !== "activated") {
      return NextResponse.json(
        { error: result.status, message: linkMessages[result.status] ?? linkMessages.invalid },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, email: result.email });
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Account activation failed");
    return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status: 400 });
  }
}
