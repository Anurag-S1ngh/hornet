import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/password-reset-forms";

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Forgot your password?"
      description="Enter the email you sign in with and we’ll send you a link to choose a new password."
      footer={
        <p>
          Remembered it?{" "}
          <Link
            className="inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline decoration-brand/50 underline-offset-4 hover:decoration-brand"
            href="/login"
          >
            Back to sign in
          </Link>
        </p>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
