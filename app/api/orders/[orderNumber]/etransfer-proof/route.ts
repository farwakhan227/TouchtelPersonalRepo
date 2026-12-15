import { checkoutErrorMessage } from "@/lib/orders/messages";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { canManagePayments } from "@/lib/admin/permissions";
import { OrderError } from "@/lib/server/orders/errors";
import { readableProof, submitEtransferProof } from "@/lib/server/payments/etransfer";
import { proofContentType, readEtransferProof } from "@/lib/server/payments/proof-storage";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await context.params;
  const admin = await getCurrentAdmin();
  const proof = await readableProof(decodeURIComponent(orderNumber), Boolean(admin && canManagePayments(admin.role)));
  if (!proof) return new NextResponse(null, { status: 404 });
  const bytes = await readEtransferProof(proof.proofFilePath);
  const extension = proof.proofFilePath.split(".").pop() ?? "";
  const type = proofContentType(extension);
  if (!bytes || !type) return new NextResponse(null, { status: 404 });
  return new NextResponse(bytes, {
    headers: {
      "content-type": type,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
}

export async function POST(request: Request, context: { params: Promise<{ orderNumber: string }> }) {
  if (request.headers.has("x-proof-file-stored") || request.headers.has("x-proof-relative-path")) {
    return NextResponse.json({ error: "proof-unavailable", message: checkoutErrorMessage("proof-unavailable") }, { status: 400 });
  }
  const { orderNumber } = await context.params;
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "proof-unavailable", message: checkoutErrorMessage("proof-unavailable") }, { status: 400 });
  }
  try {
    await submitEtransferProof(decodeURIComponent(orderNumber), formData, null);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const code = error instanceof OrderError ? error.code : "proof-unavailable";
    if (!(error instanceof OrderError)) console.error("E-Transfer proof could not be saved");
    const status = code === "proof-size" ? 413 : 400;
    const totalCents = error instanceof OrderError ? error.totalCents : undefined;
    return NextResponse.json({ error: code, message: checkoutErrorMessage(code), ...(totalCents == null ? {} : { totalCents }) }, { status });
  }
}
