import type { Route } from "next";
import Link from "next/link";

import AuthForm from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { safeNext, withNext } from "@/lib/safe-next";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const next = safeNext((await searchParams).next);

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Return to the evidence."
      description="Sign in to review your experiments, compare agent versions, and keep quality moving in the right direction."
      footer={
        <p>
          New to Hornet?{" "}
          <Link
            className="inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline decoration-brand/50 underline-offset-4 hover:decoration-brand"
            href={withNext("/signup", next) as Route}
          >
            Create an account
          </Link>
        </p>
      }
    >
      <AuthForm mode="login" next={next} />
    </AuthShell>
  );
}
