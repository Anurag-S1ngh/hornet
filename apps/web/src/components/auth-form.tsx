"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

type AuthFormProps = {
  mode: "login" | "signup";
  /** already-validated same-site path to return to after signing in */
  next?: string | null;
};

type AuthResult = {
  user: { id: string; email: string; name: string };
};

export default function AuthForm({ mode, next }: AuthFormProps) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const login = useMutation(trpc.auth.login.mutationOptions());
  const signup = useMutation(trpc.auth.signup.mutationOptions());
  const mutation = mode === "login" ? login : signup;
  const isSignup = mode === "signup";

  // Already signed in (an old tab, a bookmark, a stale link): skip the form.
  const session = useQuery(trpc.auth.session.queryOptions());
  const signedIn = Boolean(session.data);
  useEffect(() => {
    if (signedIn && !mutation.isPending) {
      router.replace((next ?? "/dashboard") as Route);
    }
  }, [signedIn, mutation.isPending, next, router]);

  function handleSuccess(result: AuthResult) {
    // Seed the session before navigation so a cached logged-out response cannot
    // redirect the user back to this form while the session query refetches.
    queryClient.setQueryData(trpc.auth.session.queryKey(), result.user);
    queryClient.setQueryData(trpc.auth.me.queryKey(), result.user);
    router.push((next ?? "/dashboard") as Route);
    router.refresh();
  }

  function handleError(error: { message: string }) {
    toast.error(error.message);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSignup) {
      signup.mutate(
        { name: name.trim(), email: email.trim(), password },
        { onSuccess: handleSuccess, onError: handleError },
      );
      return;
    }

    login.mutate(
      { email: email.trim(), password },
      { onSuccess: handleSuccess, onError: handleError },
    );
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      {isSignup ? (
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ada Lovelace"
            minLength={2}
            maxLength={80}
            required
          />
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@company.com"
          required
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="password">Password</Label>
          {!isSignup ? (
            <Link
              href="/forgot-password"
              className="rounded-sm text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          ) : null}
        </div>
        <Input
          id="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          maxLength={128}
          aria-describedby={isSignup ? "password-hint" : undefined}
          required
        />
        {isSignup ? (
          <p id="password-hint" className="text-xs leading-5 text-muted-foreground">
            Use at least 8 characters.
          </p>
        ) : null}
      </div>

      {mutation.error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
        >
          {mutation.error.message}
        </p>
      ) : null}

      <Button className="w-full" size="lg" type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
        {!mutation.isPending ? <ArrowRight data-icon="inline-end" /> : null}
      </Button>
    </form>
  );
}
