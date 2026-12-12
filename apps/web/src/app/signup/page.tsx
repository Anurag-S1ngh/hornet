import type { Route } from "next";
import Link from "next/link";

import AuthForm from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { safeNext, withNext } from "@/lib/safe-next";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const next = safeNext((await searchParams).next);

  return (
    <AuthShell
      eyebrow="Start your evaluation loop"
      title="Build agents with receipts."
      description="Create your account and set up a reproducible foundation for every agent change you ship."
      footer={
        <p>
          Already have an account?{" "}
          <Link
            className="inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline decoration-brand/50 underline-offset-4 hover:decoration-brand"
            href={withNext("/login", next) as Route}
          >
            Sign in
          </Link>
        </p>
      }
    >
      <AuthForm mode="signup" next={next} />
    </AuthShell>
  );
}
