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
import {
  ChevronsUpDown,
  CircleUser,
  LayoutDashboard,
  Building2,
  LogOut,
  MonitorX,
  Settings,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

import { BrandLockup } from "@/components/brand";
import { GradientAvatar } from "@/components/gradient-avatar";
import { TopBreadcrumb } from "@/components/top-breadcrumb";
import { useTRPC } from "@/utils/trpc";

import { sidebarActive, sidebarIdle, sidebarItem } from "./sidebar-styles";
import { SidebarProjects, useCurrentWorkspace, WorkspaceSwitcher } from "./sidebar-workspaces";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  const session = useQuery(trpc.auth.session.queryOptions());
  const { current: currentWorkspace } = useCurrentWorkspace();
  const logout = useMutation(trpc.auth.logout.mutationOptions());
  const logoutAll = useMutation(trpc.auth.logoutAll.mutationOptions());
  const signingOut = logout.isPending || logoutAll.isPending;

  useEffect(() => {
    const root = document.documentElement;
    // next-themes owns the light/dark class; this adds the app palette on top of it.
    root.classList.add("app-theme");
    return () => root.classList.remove("app-theme");
  }, []);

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

  function accountMenu(trigger: React.ReactElement, content: React.ReactNode) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} disabled={signingOut}>
          {content}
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
      <div className="app-theme dark grid min-h-svh place-items-center bg-background px-4">
        <div role="alert" className="surface-panel w-full max-w-md p-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Console unavailable</h1>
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
    // Blank while the session resolves (usually a few ms); each page shows its own loading state.
    return <div className="app-theme dark min-h-svh bg-background" />;
  }

  const { email, name } = session.data;

  return (
    <div className="app-theme dark min-h-svh bg-background text-foreground lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <a href="#app-content" className="skip-link">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-svh flex-col border-r border-sidebar-border bg-background text-sidebar-foreground lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-2">
          <WorkspaceSwitcher />
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          <ul className="space-y-0.5">
            {[
              { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
              ...(currentWorkspace
                ? [{ href: `/w/${currentWorkspace.id}`, label: "Workspace", icon: Building2 }]
                : []),
              { href: "/settings", label: "Settings", icon: Settings },
            ].map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.label}>
                  <Link
                    href={item.href as Route}
                    aria-current={active ? "page" : undefined}
                    className={`${sidebarItem} ${active ? sidebarActive : sidebarIdle}`}
                  >
                    <item.icon
                      className={`size-4 shrink-0 ${active ? "text-sidebar-primary" : "opacity-70"}`}
                      aria-hidden="true"
                    />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <SidebarProjects />
        </nav>

        <div className="border-t border-sidebar-border p-3">
          {accountMenu(
            <button
              type="button"
              aria-label="Account options"
              className={`${sidebarItem} ${sidebarIdle} h-auto w-full py-2 text-left`}
            />,
            <>
              <GradientAvatar className="size-8" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-sidebar-foreground">
                  {name || "Your account"}
                </span>
                <span className="block truncate text-xs text-sidebar-foreground/55" title={email}>
                  {email}
                </span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
            </>,
          )}
        </div>
      </aside>

      <div className="relative isolate flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/dashboard" aria-label="Hornet dashboard" className="rounded-md lg:hidden">
              <BrandLockup wordmarkClassName="text-lg" />
            </Link>
            <TopBreadcrumb />
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard"
              className="hidden rounded-md px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:block lg:hidden"
            >
              Overview
            </Link>
            {accountMenu(
              <Button
                variant="ghost"
                size="icon"
                aria-label="Account options"
                title="Account options"
                className="lg:hidden"
              />,
              <CircleUser aria-hidden="true" />,
            )}
          </div>
        </header>

        <main
          id="app-content"
          className="app-rise mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-10 lg:py-14"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
