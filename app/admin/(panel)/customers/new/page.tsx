import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add customer · Admin" };

const messages: Record<string, string> = {
  name: "Enter the customer's name (at least 2 characters).",
  email: "Enter a valid email address, or leave it blank.",
  phone: "Enter a valid phone number, or leave it blank.",
  exists: "A customer with this email already exists. Search for them in the customer list.",
  forbidden: "You do not have permission to add customers.",
  unavailable: "The customer could not be saved. Try again.",
};

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="admin-catalog admin-customers">
      <p><Link href="/admin/customers">Back to customers</Link></p>
      <section className="admin-panel-card">
        <h1>Add new customer</h1>
        {error ? <p className="admin-notice admin-notice-error" role="alert">{messages[error] ?? messages.unavailable}</p> : null}
        <form className="admin-form" method="post" action="/api/admin/customers">
          <div className="admin-form-grid">
            <label>Name <input name="name" maxLength={120} required placeholder="Required" autoComplete="off" /></label>
            <label>Phone <input name="phone" type="tel" maxLength={40} placeholder="Optional" inputMode="tel" autoComplete="off" /></label>
            <label>Email <input name="email" type="email" maxLength={180} placeholder="Optional" inputMode="email" autoComplete="off" /></label>
          </div>
          <div className="admin-form-actions">
            <button className="admin-primary" type="submit">Save customer</button>
            <Link className="admin-quiet" href="/admin/customers">Cancel</Link>
          </div>
        </form>
      </section>
    </div>
  );
}
