"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useTRPC } from "@/utils/trpc";

function FormError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
    >
      {message}
    </p>
  );
}

const linkClass =
  "font-medium text-foreground underline decoration-brand/50 underline-offset-4 hover:decoration-brand";

export function ForgotPasswordForm() {
  const trpc = useTRPC();
  const [email, setEmail] = useState("");
  const request = useMutation(trpc.auth.requestPasswordReset.mutationOptions());

  if (request.isSuccess) {
    return (
      <div role="status" className="space-y-4">
        <MailCheck className="size-8 text-brand" aria-hidden="true" />
        <p className="text-sm leading-6">
          If <strong className="break-all">{email.trim()}</strong> has a Hornet account, a reset
          link is on its way. It works once and expires in 1 hour.
        </p>
        <p className="text-sm leading-6 text-muted-foreground">
          Nothing arrived? Check spam, or{" "}
          <button type="button" className={linkClass} onClick={() => request.reset()}>
            try again
          </button>
          .
        </p>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        request.mutate({ email: email.trim() });
      }}
    >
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
      {request.error ? <FormError message={request.error.message} /> : null}
      <Button className="w-full" size="lg" type="submit" disabled={request.isPending}>
        {request.isPending ? "Sending…" : "Email me a reset link"}
        {!request.isPending ? <ArrowRight data-icon="inline-end" /> : null}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string | null }) {
  const trpc = useTRPC();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const reset = useMutation(trpc.auth.resetPassword.mutationOptions());
  const mismatch = confirm.length > 0 && confirm !== password;

  if (!token) {
    return (
      <div className="space-y-4 text-sm leading-6">
        <FormError message="This reset link is incomplete. Open the link from your email again, or request a new one." />
        <Link href="/forgot-password" className={linkClass}>
          Request a new link
        </Link>
      </div>
    );
  }

  if (reset.isSuccess) {
    return (
      <div role="status" className="space-y-5">
        <p className="text-sm leading-6">
          Your password has been changed and every device has been signed out.
        </p>
        <Button className="w-full" size="lg" nativeButton={false} render={<Link href="/login" />}>
          Sign in
          <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (password !== confirm) return;
        reset.mutate({ token, password });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="password">New password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          maxLength={128}
          aria-describedby="password-hint"
          required
        />
        <p id="password-hint" className="text-xs leading-5 text-muted-foreground">
          Use at least 8 characters.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">Confirm new password</Label>
        <Input
          id="confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          aria-invalid={mismatch || undefined}
          aria-describedby={mismatch ? "confirm-error" : undefined}
          required
        />
        {mismatch ? (
          <p id="confirm-error" className="text-xs text-destructive">
            Passwords don’t match.
          </p>
        ) : null}
      </div>
      {reset.error ? (
        <div className="space-y-2">
          <FormError message={reset.error.message} />
          <Link href="/forgot-password" className={`${linkClass} text-sm`}>
            Request a new link
          </Link>
        </div>
      ) : null}
      <Button
        className="w-full"
        size="lg"
        type="submit"
        disabled={reset.isPending || mismatch || password.length < 8}
      >
        {reset.isPending ? "Saving…" : "Set new password"}
        {!reset.isPending ? <ArrowRight data-icon="inline-end" /> : null}
      </Button>
    </form>
  );
}
