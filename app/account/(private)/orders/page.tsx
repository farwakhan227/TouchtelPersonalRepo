import { formatCents } from "@/lib/server/catalog/text";
import { fulfillmentStatusLabels, paymentMethodLabels, paymentStatusLabels } from "@/lib/orders/status";
import { formatOrderWhen } from "@/components/account/order-view";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { listCustomerOrders } from "@/lib/server/customers/orders";
import { proofCustomerLabel, proofLabelsForOrders } from "@/lib/server/payments/etransfer";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My orders | TouchTel" };

export default async function CustomerOrdersPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");
  const orders = await listCustomerOrders(customer.id);
  const proofs = await proofLabelsForOrders(orders.map((order) => order.id));

  return (
    <>
      <p className="commerce-eyebrow">MY ORDERS</p>
      <h1>Your orders</h1>
      {orders.length ? (
        <ul className="order-list order-list-full">
          {orders.map((order) => (
            <li key={order.orderNumber}>
              <a href={"/account/orders/" + order.orderNumber}>
                <strong>{order.orderNumber}</strong>
                <span>{formatOrderWhen(order.createdAt)}</span>
                <span>{formatCents(order.totalCents)}</span>
                <span>{fulfillmentStatusLabels[order.fulfillmentStatus]}</span>
                <span>{paymentStatusLabels[order.paymentStatus]}</span>
                <span>{order.paymentMethod === "etransfer" ? "E-Transfer" : paymentMethodLabels[order.paymentMethod]}</span>
                <span>{order.paymentMethod === "etransfer" ? `Transfer proof: ${proofCustomerLabel(proofs.get(order.id)?.status ?? null)}` : "View details"}</span>
                {order.paymentMethod === "etransfer" && order.paymentStatus !== "paid" && proofs.get(order.id)?.status !== "submitted" && proofs.get(order.id)?.status !== "approved" ? <span>Submit transfer proof</span> : null}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p>You have no orders yet. Guest orders are not added to an account automatically.</p>
      )}
    </>
  );
}
