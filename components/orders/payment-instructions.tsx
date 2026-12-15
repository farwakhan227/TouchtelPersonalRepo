export function PaymentInstructions({
  method,
  status,
  orderNumber,
  amountCents,
  etransferEmail,
  businessName,
}: {
  method: string;
  status: string;
  orderNumber: string;
  amountCents?: number;
  etransferEmail?: string | null;
  businessName?: string | null;
}) {
  if (method === "cod") {
    return <p className="commerce-muted">Cash on Pickup. Payment is due when you pick up your order.</p>;
  }
  if (method === "etransfer") {
    const amount = typeof amountCents === "number" ? new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(amountCents / 1000) : null;
    return (
      <section className="etransfer-instructions">
        <p>{status === "paid" ? "E-Transfer received." : "E-Transfer. Payment awaiting E-Transfer."}</p>
        {status === "pending" || status === "unpaid" ? (
          <>
            <p>Business name:</p>
            <p><strong>{businessName || "The business name is not configured."}</strong></p>
            <p>Send E-Transfer to:</p>
            {etransferEmail ? <p><strong>{etransferEmail}</strong></p> : <p>The E-Transfer destination is not configured. Contact the store and include your order number.</p>}
            {amount ? <p>Amount: <strong>{amount} CAD</strong></p> : null}
            <p>Reference: <strong>{orderNumber}</strong></p>
            <p>Please include your order number in the E-Transfer message/reference.</p>
            <p>The order will remain pending until your payment is reviewed.</p>
          </>
        ) : null}
      </section>
    );
  }
  if (method === "card") {
    if (status === "paid") return <p className="commerce-muted">Card. Payment received.</p>;
    if (status === "failed") return <p className="commerce-muted">Card. The payment was not completed.</p>;
    return <p className="commerce-muted">Card. Payment is not confirmed yet.</p>;
  }
  return null;
}
