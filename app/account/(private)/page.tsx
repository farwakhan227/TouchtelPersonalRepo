import { CanadianAddressFields } from "@/components/address/canadian-address-fields";
import { normalizeCanadianPostalCode, normalizeCanadianProvince } from "@/lib/address/canada";
import { VerifyEmailButton } from "@/components/account/verify-email-button";
import { customerErrorMessage } from "@/lib/customer/messages";
import { formatCents } from "@/lib/server/catalog/text";
import { fulfillmentStatusLabels, paymentStatusLabels } from "@/lib/orders/status";
import { formatOrderWhen } from "@/components/account/order-view";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { listCustomerOrders } from "@/lib/server/customers/orders";
import { getCustomerProfile } from "@/lib/server/customers/profile";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");
  const profile = await getCustomerProfile();
  if (!profile) redirect("/login");
  const query = await searchParams;
  const orders = await listCustomerOrders(customer.id, 5);
  const error = customerErrorMessage(query.error);

  return (
    <>
      <p className="commerce-eyebrow">MY ACCOUNT</p>
      <h1>Hello, {profile.name}</h1>
      <p className="auth-lead">{profile.email}{profile.phone ? ` · ${profile.phone}` : ""}</p>
      {query.saved ? <p className="account-saved" role="status">Your details were saved.</p> : null}
      {error ? <p className="auth-error" role="alert">{error}</p> : null}

      <section className="account-section">
        <div className="account-section-heading">
          <h2>Recent orders</h2>
          <a href="/account/orders">View all orders</a>
        </div>
        {orders.length ? (
          <ul className="order-list">
            {orders.map((order) => (
              <li key={order.orderNumber}>
                <a href={"/account/orders/" + order.orderNumber}>
                  <strong>{order.orderNumber}</strong>
                  <span>{formatOrderWhen(order.createdAt)}</span>
                  <span>{formatCents(order.totalCents)}</span>
                  <span>{fulfillmentStatusLabels[order.fulfillmentStatus]}</span>
                  <span>{paymentStatusLabels[order.paymentStatus]}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p>You have no orders yet. <a href="/shop">Browse the shop</a></p>
        )}
      </section>

      <section className="account-section">
        <h2>Account settings</h2>
        <p>Email</p>
        <p>{profile.email}</p>
        <VerifyEmailButton verified={Boolean(profile.emailVerifiedAt)} />
        <p className="auth-switch"><a href="/account/settings">Change password</a></p>
      </section>

      <section className="account-section">
        <h2>Profile</h2>
        <p className="auth-lead">Email stays with this account. Update your name, phone, and delivery details here.</p>
        <form action="/api/customer/profile" method="post" className="account-form">
          <label>Name<input name="name" defaultValue={profile.name} required minLength={2} maxLength={120} /></label>
          <label>Email<input value={profile.email} readOnly /></label>
          <label>Phone<input name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone ?? ""} required maxLength={40} placeholder="416-555-0199" /></label>
          <label className="field-wide">Address line 1<input name="addressLine1" defaultValue={profile.addressLine1 ?? ""} maxLength={200} /></label>
          <label className="field-wide">Address line 2<input name="addressLine2" defaultValue={profile.addressLine2 ?? ""} maxLength={120} /></label>
          <label>City<input name="city" defaultValue={profile.city ?? ""} maxLength={80} /></label>
          <CanadianAddressFields
            regionDefault={normalizeCanadianProvince(profile.region) ?? ""}
            postalDefault={normalizeCanadianPostalCode(profile.postalCode) ?? profile.postalCode ?? ""}
          />
          <button className="button" type="submit">Save profile</button>
        </form>
      </section>
    </>
  );
}
