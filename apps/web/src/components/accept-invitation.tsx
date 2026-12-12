"use client";

import { Button } from "@hornet/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Users } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { withNext } from "@/lib/safe-next";
import { useTRPC } from "@/utils/trpc";

const article = (role: string) => (role === "admin" ? "an admin" : `a ${role}`);

function Problem({ message }: { message: string }) {
  return (
    <div className="space-y-4">
      <p
        role="alert"
        className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
      >
        {message}
      </p>
      <Link href="/dashboard" className="text-sm font-medium underline underline-offset-4">
        Go to your workspaces
      </Link>
    </div>
  );
}

export function AcceptInvitation({ token }: { token: string | null }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();

  const preview = useQuery(
    trpc.members.previewInvitation.queryOptions(
      { token: token ?? "" },
      { enabled: Boolean(token), retry: false },
    ),
  );
  const session = useQuery(trpc.auth.session.queryOptions());
  const accept = useMutation(trpc.members.acceptInvitation.mutationOptions());

  if (!token)
    return <Problem message="This invitation link is incomplete. Open it from your email again." />;
  if (preview.isLoading || session.isLoading) {
    return (
      <div
        className="h-24 animate-pulse rounded-md bg-muted"
        aria-busy="true"
        aria-label="Loading invitation"
      />
    );
  }
  if (preview.isError || !preview.data) {
    return <Problem message={preview.error?.message ?? "This invitation can’t be used."} />;
  }

  const invite = preview.data;
  const here = `/invite?token=${encodeURIComponent(token)}`;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4 rounded-lg border border-foreground/10 bg-card p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-brand/10 text-brand-deep dark:text-brand">
          <Users className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 text-sm leading-6">
          <p className="break-words font-display text-lg font-semibold tracking-tight">
            {invite.workspaceName}
          </p>
          <p className="text-muted-foreground">
            {invite.invitedBy ?? "A teammate"} invited{" "}
            <span className="break-all">{invite.email}</span> to join as {article(invite.role)}.
          </p>
        </div>
      </div>

      {session.data ? (
        <div className="space-y-3">
          <Button
            className="w-full"
            size="lg"
            disabled={accept.isPending}
            onClick={() =>
              accept.mutate(
                { token },
                {
                  onSuccess: ({ workspaceId }) => {
                    void queryClient.invalidateQueries({
                      queryKey: trpc.workspaces.list.queryKey(),
                    });
                    router.push(`/w/${workspaceId}` as Route);
                  },
                },
              )
            }
          >
            {accept.isPending ? "Joining…" : `Join as ${session.data.name}`}
            {!accept.isPending ? <ArrowRight data-icon="inline-end" /> : null}
          </Button>
          {accept.error ? <Problem message={accept.error.message} /> : null}
          <p className="text-xs leading-5 text-muted-foreground">
            You’re signed in as {session.data.email}. Not you? Sign out from the account menu first.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={withNext("/signup", here) as Route} />}
          >
            Create an account
          </Button>
          <Button
            size="lg"
            variant="outline"
            nativeButton={false}
            render={<Link href={withNext("/login", here) as Route} />}
          >
            Sign in
          </Button>
        </div>
      )}
    </div>
  );
}
