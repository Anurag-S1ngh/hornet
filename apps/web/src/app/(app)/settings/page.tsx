"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ListSkeleton, SectionHeading } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

function Panel({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="form-panel grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_1.6fr]"
    >
      <div>
        <h2 id={id} className="font-display text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

type User = { id: string; email: string; name: string };

export default function SettingsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const session = useQuery(trpc.auth.session.queryOptions());

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (session.data) {
      setName(session.data.name);
      setEmail(session.data.email);
    }
  }, [session.data]);

  const updateProfile = useMutation(trpc.auth.updateProfile.mutationOptions());
  const changeEmail = useMutation(trpc.auth.changeEmail.mutationOptions());
  const changePassword = useMutation(trpc.auth.changePassword.mutationOptions());

  function remember(user: User) {
    queryClient.setQueryData(trpc.auth.session.queryKey(), user);
    queryClient.setQueryData(trpc.auth.me.queryKey(), user);
    void queryClient.invalidateQueries({ queryKey: trpc.members.list.pathKey() });
  }

  if (session.isLoading || !session.data) {
    return <ListSkeleton rows={3} label="Loading account" />;
  }

  const user = session.data;
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  return (
    <div className="space-y-8">
      <SectionHeading
        title="Account settings"
        description="Update how you appear to teammates and how you sign in."
      />

      <Panel
        id="profile-title"
        title="Profile"
        description="Your name is shown to members of your workspaces."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            updateProfile.mutate(
              { name: name.trim() },
              {
                onSuccess: (updated) => {
                  remember(updated);
                  toast.success("Name updated");
                },
                onError: (error) => toast.error(error.message),
              },
            );
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="settings-name">Name</Label>
            <Input
              id="settings-name"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <Button
            type="submit"
            disabled={
              updateProfile.isPending || name.trim() === user.name || name.trim().length < 2
            }
          >
            {updateProfile.isPending ? "Saving…" : "Save name"}
          </Button>
        </form>
      </Panel>

      <Panel
        id="email-title"
        title="Email"
        description="You sign in with this address, and teammates add you to workspaces with it."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            changeEmail.mutate(
              { email: email.trim(), currentPassword: emailPassword },
              {
                onSuccess: (updated) => {
                  remember(updated);
                  setEmailPassword("");
                  toast.success("Email updated");
                },
                onError: (error) => toast.error(error.message),
              },
            );
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="settings-email">Email</Label>
            <Input
              id="settings-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-email-password">Current password</Label>
            <Input
              id="settings-email-password"
              type="password"
              autoComplete="current-password"
              value={emailPassword}
              onChange={(event) => setEmailPassword(event.target.value)}
              required
            />
          </div>
          <Button
            type="submit"
            disabled={
              changeEmail.isPending ||
              email.trim().toLowerCase() === user.email ||
              emailPassword.length === 0
            }
          >
            {changeEmail.isPending ? "Saving…" : "Change email"}
          </Button>
        </form>
      </Panel>

      <Panel
        id="password-title"
        title="Password"
        description="Changing your password signs out every other device. This one stays signed in."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (mismatch) return;
            changePassword.mutate(
              { currentPassword, newPassword },
              {
                onSuccess: ({ otherSessionsSignedOut }) => {
                  setCurrentPassword("");
                  setNewPassword("");
                  setConfirmPassword("");
                  toast.success(
                    otherSessionsSignedOut > 0
                      ? `Password changed. Signed out ${otherSessionsSignedOut} other session${otherSessionsSignedOut === 1 ? "" : "s"}.`
                      : "Password changed",
                  );
                },
                onError: (error) => toast.error(error.message),
              },
            );
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="settings-current-password">Current password</Label>
            <Input
              id="settings-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-new-password">New password</Label>
            <Input
              id="settings-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              maxLength={128}
              aria-describedby="settings-new-password-hint"
              required
            />
            <p id="settings-new-password-hint" className="text-xs text-muted-foreground">
              Use at least 8 characters.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-confirm-password">Confirm new password</Label>
            <Input
              id="settings-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              aria-invalid={mismatch || undefined}
              aria-describedby={mismatch ? "settings-confirm-error" : undefined}
              required
            />
            {mismatch ? (
              <p id="settings-confirm-error" className="text-xs text-destructive">
                Passwords don’t match.
              </p>
            ) : null}
          </div>
          <Button
            type="submit"
            disabled={
              changePassword.isPending ||
              mismatch ||
              newPassword.length < 8 ||
              currentPassword.length === 0
            }
          >
            {changePassword.isPending ? "Saving…" : "Change password"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
