import { ChangePasswordForm } from "@/components/account/change-password-form";
import { getCustomerProfile } from "@/lib/server/customers/profile";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings | TouchTel" };

export default async function AccountSettingsPage() {
  const profile = await getCustomerProfile();
  if (!profile) redirect("/login");

  return (
    <>
      <p className="commerce-eyebrow">SETTINGS</p>
      <h1>Settings</h1>
      <p className="auth-lead">Change the password for {profile.email}. We email a one-time code first so the change is confirmed on that address.</p>

      <section className="account-section">
        <h2>Change password</h2>
        <ChangePasswordForm email={profile.email} />
      </section>
    </>
  );
}
