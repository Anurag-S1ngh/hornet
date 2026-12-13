"use client";

import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";

import { useTRPC } from "@/utils/trpc";

function useSignedIn() {
  const trpc = useTRPC();
  const { data: user } = useQuery(trpc.auth.session.queryOptions());
  return Boolean(user);
}

/**
 * A link for calls to action on public pages: goes to `href` (usually /signup) for visitors and
 * straight to the dashboard for anyone already signed in. Works as a Button `render` target.
 */
export function AppLink({ href, ...props }: React.ComponentProps<typeof Link>) {
  const signedIn = useSignedIn();
  return <Link {...props} href={signedIn ? ("/dashboard" as Route) : href} />;
}

/** Renders its children only for signed-out visitors, e.g. a "Log in" button. */
export function SignedOutOnly({ children }: { children: React.ReactNode }) {
  return useSignedIn() ? null : children;
}
