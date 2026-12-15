import { OrderDocument } from "@/components/account/order-view";
import { PrintReceiptButton } from "@/components/account/print-button";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { getCustomerOrder } from "@/lib/server/customers/orders";
import { etransferConfig } from "@/lib/server/payments/config";
import { proofCustomerLabel, viewerEtransferProof } from "@/lib/server/payments/etransfer";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Receipt | TouchTel" };

export default async function ReceiptPage({ params }: { params: Promise<{ orderNumber: string }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");
  const { orderNumber } = await params;
  const result = await getCustomerOrder(customer.id, decodeURIComponent(orderNumber));
  if (!result) notFound();
  const config = etransferConfig();
  const proofView = result.order.paymentMethod === "etransfer" ? await viewerEtransferProof(result.order.orderNumber) : null;

  return (
    <>
      <div className="account-section-heading no-print">
        <a href={"/account/orders/" + result.order.orderNumber}>Back to order</a>
        <PrintReceiptButton />
      </div>
      <OrderDocument
        order={result.order}
        items={result.items}
        receipt
        etransferEmail={config?.email ?? null}
        businessName={config?.businessName ?? null}
        proofLabel={result.order.paymentMethod === "etransfer" ? proofCustomerLabel(proofView?.proof?.reviewStatus ?? null) : null}
        submittedAmountCents={proofView?.proof?.amountCents ?? null}
      />
    </>
  );
}
