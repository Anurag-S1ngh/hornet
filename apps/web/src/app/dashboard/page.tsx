"use client";

import Link from "next/link";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

export default function DashboardPage() {
  const trpc = useTRPC();
  const session = useQuery(trpc.auth.session.queryOptions());
  const me = useQuery(trpc.auth.me.queryOptions(undefined, { enabled: !!session.data }));

  if (session.isLoading || (!!session.data && me.isLoading)) {
    return (
      <main className="container mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-muted-foreground">Loading...</p>
      </main>
    );
  }

  if (!session.data) {
    return (
      <main className="container mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-muted-foreground">
          You are not signed in.{" "}
          <Link className="text-foreground underline underline-offset-4" href="/login">
            Sign in
          </Link>
        </p>
      </main>
    );
  }

  if (!me.data) {
    return (
      <main className="container mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-muted-foreground">Could not load your profile.</p>
      </main>
    );
  }

  return (
    <main className="container mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="mt-2 text-sm text-muted-foreground">Signed in as {me.data.email}</p>
    </main>
  );
}
