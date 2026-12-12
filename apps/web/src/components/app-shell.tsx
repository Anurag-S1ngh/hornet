"use client";

import { Button } from "@hornet/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@hornet/ui/components/dropdown-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, LayoutDashboard, LogOut, MonitorX, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

import { BrandLockup, BrandMark } from "@/components/brand";
import { DotField } from "@/components/dot-matrix";
import { useTRPC } from "@/utils/trpc";

import { ModeToggle } from "./mode-toggle";
import { SidebarWorkspaces, useHasWorkspaces } from "./sidebar-workspaces";

const navItems = [{ href: "/dashboard", label: "Overview", icon: LayoutDashboard }] as const;

function currentSection(pathname: string) {
  if (pathname.startsWith("/settings")) return "Account settings";
  if (pathname.includes("/api-keys")) return "API keys";
  if (pathname.includes("/compare")) return "Compare";
  if (pathname.includes("/experiments/")) return "Experiment detail";
  if (pathname.includes("/experiments")) return "Experiments";
  if (pathname.includes("/evaluators")) return "Evaluators";
  if (pathname.includes("/agents")) return "Agents";
  if (pathname.startsWith("/p/")) return "Datasets";
  if (pathname.startsWith("/w/")) return "Workspace";
  return "Overview";
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  const session = useQuery(trpc.auth.session.queryOptions());
  const hasWorkspaces = useHasWorkspaces();
  const logout = useMutation(trpc.auth.logout.mutationOptions());
  const logoutAll = useMutation(trpc.auth.logoutAll.mutationOptions());
  const signingOut = logout.isPending || logoutAll.isPending;

  useEffect(() => {
    if (session.isSuccess && !session.isFetching && !session.data) {
      router.replace("/login");
    }
  }, [session.isSuccess, session.isFetching, session.data, router]);

  function afterSignOut() {
    queryClient.clear();
    router.push("/");
    router.refresh();
  }

  function handleLogout() {
    logout.mutate(undefined, {
      onSuccess: afterSignOut,
      onError: (error) => toast.error(error.message),
    });
  }

  function handleLogoutAll() {
    logoutAll.mutate(undefined, {
      onSuccess: () => {
        toast.success("Signed out on every device");
        afterSignOut();
      },
      onError: (error) => toast.error(error.message),
    });
  }

  function accountMenu(trigger: React.ReactElement) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} disabled={signingOut}>
          <LogOut aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="min-w-56">
          <DropdownMenuItem onClick={() => router.push("/settings")}>
            <Settings aria-hidden="true" />
            Account settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleLogout}>
            <LogOut aria-hidden="true" />
            Log out
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={handleLogoutAll}>
            <MonitorX aria-hidden="true" />
            Log out of all devices
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (session.isError) {
    return (
      <div className="grid min-h-svh place-items-center bg-background px-4">
        <div role="alert" className="surface-panel w-full max-w-md p-6 text-center">
          <BrandMark className="mx-auto size-8 text-brand" />
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">Console unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {session.error.message ||
              "We couldn’t verify your session. Check your connection and try again."}
          </p>
          <Button
            className="mt-6"
            onClick={() => void session.refetch()}
            disabled={session.isRefetching}
          >
            {session.isRefetching ? "Reconnecting…" : "Try again"}
          </Button>
        </div>
      </div>
    );
  }

  if (session.isLoading || !session.data) {
    return (
      <div className="grid min-h-svh place-items-center bg-background">
        <div className="flex flex-col items-center gap-5">
          <BrandMark className="size-8 text-brand" />
          <div className="w-40 text-dot-blue">
            <DotField rows={6} cols={20} density={0.5} />
          </div>
          <p className="label-caps">Loading your console</p>
        </div>
      </div>
    );
  }

  const email = session.data.email;
  const initial = email.charAt(0).toUpperCase();

  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <a href="#app-content" className="skip-link">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-svh flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
        <div className="flex h-[4.75rem] items-center border-b border-sidebar-border px-5">
          <Link href="/" aria-label="Hornet home" className="rounded-md">
            <BrandLockup markClassName="size-5" wordmarkClassName="text-xl" />
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-6" aria-label="Workspace navigation">
          <p className="label-caps px-3 text-sidebar-foreground/40">Workspace</p>
          <ul className="mt-3 space-y-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`group flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "text-sidebar-foreground/60 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                    }`}
                  >
                    <item.icon
                      className={`size-4 ${active ? "text-sidebar-primary" : ""}`}
                      aria-hidden="true"
                    />
                    {item.label}
                    {active ? (
                      <span
                        className="ml-auto size-1.5 rounded-full bg-sidebar-primary"
                        aria-hidden="true"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>

          {hasWorkspaces ? (
            <div className="mt-8">
              <p className="label-caps px-3 text-sidebar-foreground/40">Workspaces</p>
              <SidebarWorkspaces />
            </div>
          ) : (
            <div className="mt-10 rounded-lg border border-sidebar-border bg-white/[0.025] p-4">
              <p className="label-caps text-sidebar-foreground/40">Evaluation loop</p>
              <ol className="mt-4 space-y-3">
                {["Pin a dataset", "Run an agent", "Compare results"].map((step, index) => (
                  <li
                    key={step}
                    className="flex items-center gap-3 text-xs text-sidebar-foreground/55"
                  >
                    <span className="font-mono text-[0.625rem] text-sidebar-primary">
                      0{index + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
              <Link
                href="/dashboard"
                className="mt-5 flex items-center justify-between border-t border-sidebar-border pt-3 text-xs text-sidebar-foreground/70 transition-colors hover:text-sidebar-foreground"
              >
                Choose a workspace
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-3 rounded-md px-2 py-2">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-md bg-sidebar-accent font-mono text-xs text-sidebar-primary"
              aria-hidden="true"
            >
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium">Your account</p>
              <p className="mt-0.5 truncate text-xs text-sidebar-foreground/45" title={email}>
                {email}
              </p>
            </div>
            {accountMenu(
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Account options"
                title="Account options"
                className="text-sidebar-foreground/55 hover:bg-sidebar-accent hover:text-sidebar-foreground"
              />,
            )}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-[4.75rem] items-center justify-between border-b border-foreground/8 bg-background/90 px-4 backdrop-blur-xl sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/dashboard" aria-label="Hornet dashboard" className="rounded-md lg:hidden">
              <BrandLockup markClassName="size-5" wordmarkClassName="text-lg" />
            </Link>
            <div className="hidden items-center gap-2 text-sm lg:flex">
              <span className="text-muted-foreground">Hornet</span>
              <span className="text-muted-foreground/45" aria-hidden="true">
                /
              </span>
              <span className="font-medium">{currentSection(pathname)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard"
              className="hidden rounded-md px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:block lg:hidden"
            >
              Overview
            </Link>
            <span className="label-caps hidden text-muted-foreground/70 xl:block">
              Evaluation console
            </span>
            <ModeToggle />
            {accountMenu(
              <Button
                variant="ghost"
                size="icon"
                aria-label="Account options"
                title="Account options"
                className="lg:hidden"
              />,
            )}
          </div>
        </header>

        <main
          id="app-content"
          className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-10 lg:py-12"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
