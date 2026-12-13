"use client";

import { Button } from "@hornet/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { useTRPC } from "@/utils/trpc";

import { BrandLockup } from "./brand";

export default function SiteHeader() {
  const trpc = useTRPC();
  const { data: user } = useQuery(trpc.auth.session.queryOptions());

  return (
    <header className="border-b border-foreground/10">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" aria-label="Hornet home">
          <BrandLockup wordmarkClassName="text-lg" />
        </Link>

        <nav className="flex items-center gap-6">
          {user ? (
            <Link
              href="/dashboard"
              className="label-caps text-foreground transition-opacity hover:opacity-60"
            >
              Dashboard
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="label-caps text-foreground transition-opacity hover:opacity-60"
              >
                Log in
              </Link>
              <Button nativeButton={false} render={<Link href="/signup" />}>
                Get started
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
