"use client";

import { Button } from "@hornet/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { DotField } from "@/components/dot-matrix";
import { useTRPC } from "@/utils/trpc";

import { ModeToggle } from "./mode-toggle";

const navItems = [{ href: "/dashboard", label: "Overview" }] as const;

export default function AppShell({ children }: { children: React.ReactNode }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  const session = useQuery(trpc.auth.session.queryOptions());
  const logout = useMutation(trpc.auth.logout.mutationOptions());

  useEffect(() => {
    if (!session.isLoading && !session.data) {
      router.replace("/login");
    }
  }, [session.isLoading, session.data, router]);

  function handleLogout() {
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.clear();
        router.push("/");
        router.refresh();
      },
    });
  }

  if (session.isLoading || !session.data) {
    return (
      <div className="grid min-h-svh place-items-center bg-background">
        <div className="w-40 text-dot-blue">
          <DotField rows={6} cols={20} density={0.5} />
        </div>
        <span className="sr-only">Loading</span>
      </div>
    );
  }

  return (
    <div className="grid min-h-svh grid-cols-1 bg-background lg:grid-cols-[15rem_1fr]">
      <aside className="hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
        <div className="border-b border-sidebar-border px-5 py-5">
          <Link href="/" className="font-display text-xl tracking-tight">
            Hornet<span className="text-signal">.</span>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-6">
          <p className="label-caps px-2 text-sidebar-foreground/50">Workspace</p>
          <ul className="mt-3 space-y-0.5">
            {navItems.map((item) => {
              const active = pathname === item.href;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between px-2 py-2 text-sm transition-colors ${
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                    }`}
                  >
                    {item.label}
                    {active ? <span className="size-1.5 bg-signal" aria-hidden /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-sidebar-border px-3 py-4">
          <p className="truncate px-2 font-mono text-xs text-sidebar-foreground/60">
            {session.data.email}
          </p>
          <div className="mt-3 flex items-center justify-between px-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              disabled={logout.isPending}
              className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <LogOut data-icon="inline-start" />
              Log out
            </Button>
            <ModeToggle />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between border-b border-foreground/10 px-6 py-4 lg:px-10">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="font-display text-lg lg:hidden">
              Hornet<span className="text-signal">.</span>
            </Link>
            <p className="label-caps hidden lg:block">Agent evaluation platform</p>
          </div>
          <Link
            href="/dashboard"
            className="label-caps text-muted-foreground transition-opacity hover:opacity-60 lg:hidden"
          >
            {session.data.email}
          </Link>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 lg:px-10 lg:py-14">
          {children}
        </main>
      </div>
    </div>
  );
}
