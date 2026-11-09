import Link from "next/link";
import AuthForm from "@/components/auth-form";
import SiteHeader from "@/components/site-header";

export default function LoginPage() {
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />
      <main className="flex items-start justify-center px-4 py-16">
        <div className="w-full max-w-sm">
          <p className="label-caps">Welcome back</p>
          <h1 className="mt-3 font-sans text-4xl font-semibold leading-none tracking-[-0.04em]">
            Sign in
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Continue to your dashboard to manage experiments.
          </p>
          <div className="mt-8">
            <AuthForm mode="login" />
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Need an account?{" "}
            <Link className="text-foreground underline underline-offset-4" href="/signup">
              Sign up
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
