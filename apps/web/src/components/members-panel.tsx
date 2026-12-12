"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, UserMinus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

type Role = "owner" | "admin" | "member";

const ROLE_LABEL: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const ROLE_HELP =
  "Owners manage everything, including other owners. Admins manage projects and members. Members view and run evaluations.";

const selectClass =
  "h-11 rounded-md border border-input bg-card px-3 text-sm shadow-xs outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9";

/** Roles the current user may assign; mirrors the API so the UI never offers a forbidden choice. */
function assignableRoles(myRole: Role): Role[] {
  return myRole === "owner" ? ["owner", "admin", "member"] : ["admin", "member"];
}

export function MembersPanel({ workspaceId, myRole }: { workspaceId: string; myRole: Role }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const session = useQuery(trpc.auth.session.queryOptions());
  const members = useQuery(trpc.members.list.queryOptions({ workspaceId }));
  const add = useMutation(trpc.members.invite.mutationOptions());
  const revoke = useMutation(trpc.members.revokeInvitation.mutationOptions());
  const updateRole = useMutation(trpc.members.updateRole.mutationOptions());
  const remove = useMutation(trpc.members.remove.mutationOptions());

  const canManage = myRole === "owner" || myRole === "admin";
  const invitations = useQuery(
    trpc.members.invitations.queryOptions({ workspaceId }, { enabled: canManage }),
  );
  const me = session.data?.id;
  const list = members.data ?? [];
  const ownerCount = list.filter((member) => member.role === "owner").length;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: trpc.members.list.queryKey({ workspaceId }) });
    void queryClient.invalidateQueries({
      queryKey: trpc.members.invitations.queryKey({ workspaceId }),
    });
    void queryClient.invalidateQueries({ queryKey: trpc.workspaces.get.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
  }

  function handleAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    add.mutate(
      { workspaceId, email: email.trim(), role },
      {
        onSuccess: (result) => {
          toast.success(
            result.status === "added"
              ? `${result.member.name} added as ${ROLE_LABEL[result.member.role].toLowerCase()}`
              : `Invitation sent to ${result.email}`,
          );
          setEmail("");
          setRole("member");
          setShowForm(false);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleRole(userId: string, next: Role) {
    updateRole.mutate(
      { workspaceId, userId, role: next },
      {
        onSuccess: () => {
          toast.success("Role updated");
          refresh();
        },
        onError: (error) => {
          toast.error(error.message);
          refresh();
        },
      },
    );
  }

  function handleRemove(userId: string) {
    const leaving = userId === me;
    remove.mutate(
      { workspaceId, userId },
      {
        onSuccess: () => {
          setConfirmRemove(null);
          if (leaving) {
            toast.success("You left the workspace");
            void queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
            router.push("/dashboard");
            return;
          }
          toast.success("Member removed");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <section aria-labelledby="members-title">
      <SectionHeading
        id="members-title"
        title="Members"
        description={ROLE_HELP}
        count={members.data ? list.length : undefined}
        action={
          canManage ? (
            <Button
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
              aria-expanded={showForm}
              aria-controls="member-add-form"
            >
              {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {showForm ? "Close form" : "Invite"}
            </Button>
          ) : null
        }
      />

      {showForm && canManage ? (
        <form
          id="member-add-form"
          onSubmit={handleAdd}
          className="form-panel mt-6 grid gap-5 p-5 sm:p-6 lg:grid-cols-[1.6fr_1fr_auto] lg:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="member-email">Email</Label>
            <Input
              id="member-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="teammate@company.com"
              aria-describedby="member-email-hint"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="member-role">Role</Label>
            <select
              id="member-role"
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
              className={`${selectClass} w-full`}
            >
              {assignableRoles(myRole).map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABEL[option]}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={add.isPending}>
            {add.isPending ? "Sending…" : "Invite"}
          </Button>
          <p id="member-email-hint" className="text-xs text-muted-foreground lg:col-span-3">
            People who already use Hornet are added right away. Anyone else gets an email with a
            link to join, valid for 7 days.
          </p>
        </form>
      ) : null}

      {members.isLoading ? (
        <ListSkeleton label="Loading members" />
      ) : members.isError ? (
        <QueryError
          error={members.error}
          onRetry={() => void members.refetch()}
          pending={members.isRefetching}
        />
      ) : (
        <ul className="mt-6 divide-y divide-foreground/8 rounded-lg border border-foreground/8 bg-card">
          {list.map((member) => {
            const isMe = member.userId === me;
            const lastOwner = member.role === "owner" && ownerCount <= 1;
            // admins cannot touch owners; nobody can demote or remove the last owner
            const canEditRole =
              canManage && !lastOwner && (myRole === "owner" || member.role !== "owner");
            const canRemove =
              !lastOwner &&
              (isMe || (canManage && (myRole === "owner" || member.role !== "owner")));
            const roleOptions = Array.from(new Set([member.role, ...assignableRoles(myRole)]));

            return (
              <li
                key={member.userId}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-md bg-muted/60 font-mono text-xs uppercase text-muted-foreground"
                    aria-hidden="true"
                  >
                    {member.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {member.name}
                      {isMe ? (
                        <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                      ) : null}
                    </p>
                    <p className="truncate font-mono text-xs text-muted-foreground">
                      {member.email}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {canEditRole ? (
                    <>
                      <label htmlFor={`role-${member.userId}`} className="sr-only">
                        Role for {member.name}
                      </label>
                      <select
                        id={`role-${member.userId}`}
                        value={member.role}
                        disabled={updateRole.isPending}
                        onChange={(event) => handleRole(member.userId, event.target.value as Role)}
                        className={selectClass}
                      >
                        {roleOptions.map((option) => (
                          <option key={option} value={option}>
                            {ROLE_LABEL[option]}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span
                      className="rounded-full border border-foreground/10 px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-muted-foreground"
                      title={lastOwner ? "The last owner can’t be changed or removed" : undefined}
                    >
                      {ROLE_LABEL[member.role]}
                    </span>
                  )}

                  {canRemove ? (
                    confirmRemove === member.userId ? (
                      <div
                        className="flex items-center gap-2"
                        role="group"
                        aria-label={`Confirm removing ${member.name}`}
                      >
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleRemove(member.userId)}
                          disabled={remove.isPending}
                        >
                          {remove.isPending ? "Removing…" : isMe ? "Leave" : "Remove"}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size={isMe ? "sm" : "icon-sm"}
                        aria-label={isMe ? "Leave workspace" : `Remove ${member.name}`}
                        title={isMe ? "Leave workspace" : `Remove ${member.name}`}
                        onClick={() => setConfirmRemove(member.userId)}
                      >
                        <UserMinus
                          data-icon={isMe ? "inline-start" : undefined}
                          aria-hidden="true"
                        />
                        {isMe ? "Leave" : null}
                      </Button>
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canManage && (invitations.data ?? []).length > 0 ? (
        <div className="mt-6">
          <p className="label-caps">Pending invitations</p>
          <ul className="mt-3 divide-y divide-foreground/8 rounded-lg border border-foreground/8 bg-card">
            {(invitations.data ?? []).map((invite) => (
              <li
                key={invite.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm">{invite.email}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {ROLE_LABEL[invite.role]}
                    {invite.invitedBy ? ` · invited by ${invite.invitedBy}` : ""} ·{" "}
                    {invite.expired ? (
                      <span className="text-destructive">expired, invite again to resend</span>
                    ) : (
                      `expires ${new Date(invite.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                    )}
                  </p>
                </div>
                {myRole === "owner" || invite.role !== "owner" ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revoke.isPending}
                    aria-label={`Revoke invitation for ${invite.email}`}
                    onClick={() =>
                      revoke.mutate(
                        { id: invite.id },
                        {
                          onSuccess: () => {
                            toast.success("Invitation revoked");
                            refresh();
                          },
                          onError: (error) => toast.error(error.message),
                        },
                      )
                    }
                  >
                    Revoke
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
