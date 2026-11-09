"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { useTRPC } from "@/utils/trpc";

import { BrandLockup } from "./brand";
import { ModeToggle } from "./mode-toggle";

export default function SiteHeader() {
  const trpc = useTRPC();
  const { data: user } = useQuery(trpc.auth.session.queryOptions());

  return (
    <header className="border-b border-foreground/10">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" aria-label="Hornet home">
          <BrandLockup markClassName="size-5" wordmarkClassName="text-lg" />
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
              <Link
                href="/signup"
                className="label-caps rounded-[4px] bg-brand px-4 py-2.5 text-paper transition-colors hover:bg-brand-deep"
              >
                Get started
              </Link>
            </>
          )}
          <ModeToggle />
        </nav>
      </div>
    </header>
  );
}
