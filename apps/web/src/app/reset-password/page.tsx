import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/password-reset-forms";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await searchParams;

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Choose a new password."
      description="Setting a new password signs you out everywhere, so anyone using your old one loses access."
      footer={
        <p>
          <Link
            className="inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline decoration-brand/50 underline-offset-4 hover:decoration-brand"
            href="/login"
          >
            Back to sign in
          </Link>
        </p>
      }
    >
      <ResetPasswordForm token={typeof token === "string" && token ? token : null} />
    </AuthShell>
  );
}
