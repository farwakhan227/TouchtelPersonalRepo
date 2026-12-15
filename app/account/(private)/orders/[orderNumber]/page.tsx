import { OrderDocument, OrderStatusTrack } from "@/components/account/order-view";
import { EtransferProofForm } from "@/components/orders/etransfer-proof-form";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { getCustomerOrder } from "@/lib/server/customers/orders";
import { etransferConfig } from "@/lib/server/payments/config";
import { proofCustomerLabel, viewerEtransferProof } from "@/lib/server/payments/etransfer";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order | TouchTel" };

export default async function CustomerOrderPage({ params }: { params: Promise<{ orderNumber: string }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");
  const { orderNumber } = await params;
  const result = await getCustomerOrder(customer.id, decodeURIComponent(orderNumber));
  if (!result) notFound();
  const config = etransferConfig();
  const proofView = result.order.paymentMethod === "etransfer" ? await viewerEtransferProof(result.order.orderNumber) : null;
  const proof = proofView?.accessible ? proofView.proof : null;
  const canSubmit = Boolean(proofView?.accessible) && result.order.paymentStatus !== "paid" && proof?.reviewStatus !== "submitted" && proof?.reviewStatus !== "approved";

  return (
    <>
      <p className="commerce-eyebrow">ORDER</p>
      <div className="account-section-heading">
        <h1>{result.order.orderNumber}</h1>
        <a className="button" href={"/account/orders/" + result.order.orderNumber + "/receipt"}>Print Receipt</a>
      </div>
      <OrderStatusTrack status={result.order.fulfillmentStatus} />
      <OrderDocument
        order={result.order}
        items={result.items}
        etransferEmail={config?.email ?? null}
        businessName={config?.businessName ?? null}
        proofLabel={result.order.paymentMethod === "etransfer" ? proofCustomerLabel(proof?.reviewStatus ?? null) : null}
        rejectionReason={proof?.reviewStatus === "rejected" ? proof.reviewNote : null}
        submittedAmountCents={proof?.amountCents ?? null}
      />
      {canSubmit ? (
        <EtransferProofForm
          orderNumber={result.order.orderNumber}
          label={proof?.reviewStatus === "rejected" ? "Submit new proof" : "I have sent the E-Transfer"}
          defaultEmail={result.order.customerEmail}
          totalCents={result.order.totalCents}
        />
      ) : null}
    </>
  );
}
