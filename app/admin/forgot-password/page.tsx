import { AdminForgotPasswordForm } from "@/components/admin/admin-forgot-password-form";
import { ADMIN_MIN_PASSWORD_LENGTH } from "@/lib/server/admin/account";
import type { Metadata } from "next";
import "../admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forgot admin password" };

export default function ForgotAdminPasswordPage() {
  return (
    <main className="admin-login">
      <div className="admin-card">
        <div>
          <h1>Forgot password</h1>
          <p>Enter the administrator email. We will send a 6-digit code. After the code is confirmed, you can choose a new password and sign in.</p>
        </div>
        <AdminForgotPasswordForm minLength={ADMIN_MIN_PASSWORD_LENGTH} />
        <a href="/admin/login">Back to sign in</a>
      </div>
    </main>
  );
}
