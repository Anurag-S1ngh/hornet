"use client";

import { Button } from "@hornet/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useTRPC } from "@/utils/trpc";

import { ModeToggle } from "./mode-toggle";

export default function Header() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: user } = useQuery(trpc.auth.session.queryOptions());
  const logout = useMutation(trpc.auth.logout.mutationOptions());

  function handleLogout() {
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.clear();
        router.push("/");
        router.refresh();
      },
    });
  }

  return (
    <div>
      <div className="flex flex-row items-center justify-between px-2 py-1">
        <nav className="flex gap-4 text-lg">
          {user ? (
            <Link href="/dashboard">Dashboard</Link>
          ) : (
            <>
              <Link href="/login">Login</Link>
              <Link href="/signup">Sign up</Link>
            </>
          )}
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <Button size="sm" variant="ghost" onClick={handleLogout} disabled={logout.isPending}>
              Log out
            </Button>
          ) : null}
          <ModeToggle />
        </div>
      </div>
      <hr />
    </div>
  );
}
