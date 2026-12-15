import { AnnouncementSettingsForm } from '@/components/admin/announcement-settings-form';
import { announcementMessages } from '@/lib/server/catalog/announcements';
import { AdminChangePasswordForm } from '@/components/admin/admin-change-password-form';
import { formatTorontoDateTime } from '@/lib/admin/calendar-date';
import { defaultTaxRate, deliverySettings, invoiceFooters } from '@/lib/server/catalog/settings';
import { adminCan } from '@/lib/admin/permissions';
import {
  ADMIN_MIN_PASSWORD_LENGTH,
  adminRecoveryEmail,
  listAdminSecurityEvents,
  listAdminSessions,
} from "@/lib/server/admin/account";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import { emailDeliveryConfig } from "@/lib/server/payments/config";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account · Admin" };

const SAVED: Record<string, string> = {
  "1": "Tax settings saved.",
  name: "Name updated.",
  password: "Password changed successfully.",
  email: "A confirmation link was sent to the new email address. The login email will change after it is confirmed.",
  "email-preview": "Email delivery is not configured. Use the development confirmation link below. The login email has not changed yet.",
  "email-confirmed": "Login email updated.",
  sessions: "Other sessions were signed out.",
};

const ERRORS: Record<string, string> = {
  "invalid-announcements": "Enter messages of 1–300 characters, with at most 30 messages.",
  "invalid-tax": "Enter a tax percentage from 0 to 100 with up to two decimal places.",
  "invalid-delivery": "Enter nonnegative delivery amounts with up to two decimal places.",
  "invalid-footer": "Invoice footers must be 300 characters or fewer and cannot contain control characters.",
  name: "Enter your name.",
  "password-current": "Current password is incorrect.",
  "password-rules": `Use at least ${ADMIN_MIN_PASSWORD_LENGTH} characters.`,
  "password-mismatch": "The new passwords do not match.",
  "password-same": "Choose a different password.",
  "email-invalid": "Enter a valid email address.",
  "email-same": "That is already your login email.",
  "email-taken": "That email is already used by another administrator.",
  "email-unavailable": "The confirmation email could not be sent. The login email was not changed.",
  unavailable: "That change could not be saved. Try again.",
};

const EVENTS: Record<string, string> = {
  name_updated: "Name updated",
  password_changed: "Password changed",
  password_reset: "Password reset",
  email_change_requested: "Email change requested",
  email_changed: "Login email changed",
  sessions_revoked: "Other sessions signed out",
  signed_out_everywhere: "Signed out everywhere",
  team_member_invited: "Team member invited",
  team_invite_revoked: "Team invitation revoked",
  team_invite_link_created: "Team invitation link copied",
  team_invite_accepted: "Team invitation accepted",
  team_member_role_changed: "Team member role changed",
  team_member_deactivated: "Team member deactivated",
  team_member_reactivated: "Team member reactivated",
  team_member_sessions_revoked: "Team member sessions signed out",
};

const ROLES: Record<string, string> = {
  owner: "Owner",
  admin: "Administrator",
  staff: "Staff",
};

// Email-change confirmation links are paused with the Login email section.
// function safePreview(value: string | undefined) {
//   if (!value || process.env.NODE_ENV === "production" || !value.startsWith("/admin/confirm-email?token=")) return null;
//   const token = value.slice("/admin/confirm-email?token=".length);
//   if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
//   return value;
// }

function when(value: string) {
  return formatTorontoDateTime(value);
}

export default async function AdminAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; preview?: string; section?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) redirectToPublicPage("/admin/login");
  const taxRate = await defaultTaxRate();
  const delivery = await deliverySettings();
  const footers = await invoiceFooters();
  const announcements = adminCan(admin.role, 'catalog') ? await announcementMessages() : [];
  const params = await searchParams;
  const sessions = await listAdminSessions(admin.id);
  const events = await listAdminSecurityEvents(admin.id);
  // const preview = params.saved === "email-preview" ? safePreview(params.preview) : null;
  const saved = params.saved ? params.section === 'delivery' ? 'Delivery settings saved.' : params.section === 'announcements' ? 'Announcement settings saved.' : params.section === 'invoice-footers' ? 'Invoice footers saved.' : SAVED[params.saved] : undefined;
  const error = params.error ? ERRORS[params.error] ?? ERRORS.unavailable : undefined;

  return (
    <div className="admin-account">
      <h1>Account & Security</h1>
      {saved ? <p className="admin-banner">{saved}</p> : null}
      {error ? <p className="admin-banner admin-banner-error" role="alert">{error}</p> : null}
      {/* {preview ? <p className="admin-banner">Development confirmation link: <a href={preview}>Confirm new email</a></p> : null} */}

      {adminCan(admin.role, 'catalog') ? <section className="admin-panel-card">
        <h2>Tax Management</h2>
        <form className="admin-form" method="post" action="/api/admin/settings/tax">
          <label>Default tax percentage<input name="defaultTaxRate" type="number" min="0" max="100" step="0.01" required defaultValue={taxRate / 100} /></label>
          <p>Used for new products. Existing products retain their own tax settings.</p>
          <button className="admin-primary" type="submit">Save tax settings</button>
        </form>
      </section> : null}
      {adminCan(admin.role, 'catalog') ? <section className="admin-panel-card">
        <h2>Delivery Settings</h2>
        <form className="admin-form" method="post" action="/api/admin/settings/delivery">
          <label>Free shipping threshold (CAD)<input name="freeShippingThreshold" type="number" min="0" max="9999999.999" step="0.001" required defaultValue={(delivery.freeShippingThresholdCents / 1000).toFixed(3)} /></label>
          <label>Delivery fee (CAD)<input name="deliveryFee" type="number" min="0" max="9999999.999" step="0.001" required defaultValue={(delivery.deliveryFeeCents / 1000).toFixed(3)} /></label>
          <label className="admin-check admin-delivery-rule"><input name="deliveryRuleEnabled" type="checkbox" defaultChecked={delivery.deliveryRuleEnabled} /> Enable delivery rule</label>
          <p>Based on subtotal after discounts, before tax. Store pickup is always free. Disabling this rule makes delivery free.</p>
          <button className="admin-primary" type="submit">Save delivery settings</button>
        </form>
      </section> : null}
      {adminCan(admin.role, 'catalog') ? <section className="admin-panel-card">
        <h2>Invoice Footers</h2>
        <form className="admin-form" method="post" action="/api/admin/settings/invoice-footers">
          <label>Sales invoice footer<input name="salesInvoiceFooter" type="text" maxLength={300} defaultValue={footers.salesInvoiceFooter} /></label>
          <label>Repair invoice footer<input name="repairInvoiceFooter" type="text" maxLength={300} defaultValue={footers.repairInvoiceFooter} /></label>
          <p>Shown at the bottom of printed sales invoices and repair invoices. Up to 300 characters each. Leave empty to show no footer.</p>
          <button className="admin-primary" type="submit">Save invoice footers</button>
        </form>
      </section> : null}
      {adminCan(admin.role, 'catalog') ? <section className="admin-panel-card">
        <h2>Announcement Bar</h2>
        <AnnouncementSettingsForm initialMessages={announcements}/>
      </section> : null}
      <section className="admin-panel-card">
        <h2>Profile</h2>
        <dl className="payment-details">
          <dt>Name</dt>
          <dd>{admin.name}</dd>
          <dt>Login email</dt>
          <dd>{admin.email}</dd>
          <dt>Role</dt>
          <dd>{ROLES[admin.role] ?? "Staff"}</dd>
          <dt>Account status</dt>
          <dd>Active</dd>
        </dl>
        <form className="admin-form" method="post" action="/api/admin/account/profile">
          <label>
            Name
            <input name="name" defaultValue={admin.name} required minLength={2} maxLength={80} autoComplete="name" />
          </label>
          <p>Role stays owner-controlled and cannot be changed from this page.</p>
          <button className="admin-primary" type="submit">Save name</button>
        </form>
      </section>

      {/* Login email change is paused. Password change is the only email-related account action for now.
      <section className="admin-panel-card">
        <h2>Login email</h2>
        <p>The new address receives a confirmation link. This login email changes only after that link is opened.</p>
        <form className="admin-form" method="post" action="/api/admin/account/email">
          <label>
            New email
            <input name="email" type="email" required maxLength={180} autoComplete="email" />
          </label>
          <label>
            Current password
            <input name="currentPassword" type="password" required autoComplete="current-password" />
          </label>
          <button className="admin-primary" type="submit">Send confirmation</button>
        </form>
      </section>
      */}

      <section className="admin-panel-card">
        <h2>Password</h2>
        <p>Confirm a code sent to {admin.email}, then choose a new password. Use at least {ADMIN_MIN_PASSWORD_LENGTH} characters. Other sessions are signed out after the password changes.</p>
        <AdminChangePasswordForm email={admin.email} minLength={ADMIN_MIN_PASSWORD_LENGTH} />
      </section>

      <section className="admin-panel-card">
        <h2>Sessions</h2>
        <ul className="admin-session-list">
          {sessions.map((session) => (
            <li key={session.id}>
              <strong>{session.id === admin.sessionId ? "This session" : "Other session"}</strong>
              <span>Started {when(session.createdAt)}</span>
              <span>Expires {when(session.expiresAt)}</span>
            </li>
          ))}
        </ul>
        <div className="admin-form-actions">
          <form method="post" action="/api/admin/account/sessions">
            <input type="hidden" name="action" value="others" />
            <button className="admin-quiet" type="submit">Log out of all other sessions</button>
          </form>
          <form method="post" action="/api/admin/account/sessions">
            <input type="hidden" name="action" value="everywhere" />
            <button className="admin-quiet" type="submit">Log out everywhere</button>
          </form>
        </div>
      </section>

      <section className="admin-panel-card">
        <h2>Recovery</h2>
        <p>
          {adminRecoveryEmail()
            ? "A trusted recovery address is configured. Forgot-email requests from the sign-in page go only to that address."
            : "No recovery address is configured. Someone who forgets the login email should contact the store owner or system administrator."}
        </p>
        <p>{emailDeliveryConfig() ? "Email delivery is configured." : "Email delivery is not configured, so reset and confirmation links stay on this server during local development only."}</p>
        {events.length ? (
          <ul className="admin-session-list">
            {events.map((entry) => (
              <li key={`${entry.event}-${entry.createdAt}`}>
                <strong>{EVENTS[entry.event] ?? "Security update"}</strong>
                <span>{when(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

