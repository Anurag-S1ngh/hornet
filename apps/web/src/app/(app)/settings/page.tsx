"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ListSkeleton } from "@/components/ui-states";
import { GradientAvatar } from "@/components/gradient-avatar";
import { useTRPC } from "@/utils/trpc";

/**
 * One setting: title, description and content on top, then a footer strip with a hint on the
 * left and the action on the right. `danger` gives it a red frame and footer.
 */
function SettingCard({
  id,
  title,
  description,
  aside,
  footer,
  action,
  danger = false,
  onSubmit,
  children,
}: {
  id: string;
  title: string;
  description: React.ReactNode;
  aside?: React.ReactNode;
  footer?: React.ReactNode;
  action?: React.ReactNode;
  danger?: boolean;
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
  children?: React.ReactNode;
}) {
  const body = (
    <>
      <div className="flex gap-6 p-6">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-xl font-semibold tracking-[-0.02em]">
            {title}
          </h2>
          <div className="mt-2 text-sm leading-6 text-muted-foreground">{description}</div>
          {children ? <div className="mt-5 max-w-sm space-y-3">{children}</div> : null}
        </div>
        {aside}
      </div>
      <div
        className={`flex min-h-14 items-center justify-between gap-4 border-t px-6 py-3 ${
          danger
            ? "border-destructive/25 bg-destructive/[0.06]"
            : "border-border bg-muted/40 dark:bg-white/[0.02]"
        }`}
      >
        <p className="text-sm text-muted-foreground">{footer}</p>
        {action ? <div className="flex shrink-0 gap-2">{action}</div> : null}
      </div>
    </>
  );

  const className = `overflow-hidden rounded-lg border bg-card ${
    danger ? "border-destructive/30" : "border-border"
  }`;

  return onSubmit ? (
    <form aria-labelledby={id} onSubmit={onSubmit} className={className}>
      {body}
    </form>
  ) : (
    <section aria-labelledby={id} className={className}>
      {body}
    </section>
  );
}

type User = { id: string; email: string; name: string };

export default function SettingsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const session = useQuery(trpc.auth.session.queryOptions());

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (session.data) {
      setName(session.data.name);
      setEmail(session.data.email);
    }
  }, [session.data]);

  const updateProfile = useMutation(trpc.auth.updateProfile.mutationOptions());
  const changeEmail = useMutation(trpc.auth.changeEmail.mutationOptions());
  const changePassword = useMutation(trpc.auth.changePassword.mutationOptions());
  const logoutAll = useMutation(trpc.auth.logoutAll.mutationOptions());

  function remember(user: User) {
    queryClient.setQueryData(trpc.auth.session.queryKey(), user);
    queryClient.setQueryData(trpc.auth.me.queryKey(), user);
    void queryClient.invalidateQueries({ queryKey: trpc.members.list.pathKey() });
  }

  if (session.isLoading || !session.data) {
    return <ListSkeleton rows={3} label="Loading account" />;
  }

  const user = session.data;
  const nameChanged = name.trim() !== user.name;
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  async function copyId() {
    try {
      await navigator.clipboard.writeText(user.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn’t copy. Select the ID and copy it manually.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <h1 className="sr-only">Account settings</h1>

      <SettingCard
        id="avatar-title"
        title="Avatar"
        description={
          <>
            This is your avatar.
            <br />
            It’s shown next to your name wherever teammates see you.
          </>
        }
        aside={<GradientAvatar className="size-20" />}
        footer="Custom avatars aren’t available yet."
      />

      <SettingCard
        id="name-title"
        title="Display Name"
        description="Please enter your full name, or a display name you are comfortable with."
        footer="Please use 80 characters at maximum."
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
        action={
          <Button
            type="submit"
            size="sm"
            aria-label="Save name"
            disabled={updateProfile.isPending || !nameChanged || name.trim().length < 2}
          >
            {updateProfile.isPending ? "Saving…" : "Save"}
          </Button>
        }
      >
        <Label htmlFor="settings-name" className="sr-only">
          Display name
        </Label>
        <Input
          id="settings-name"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          maxLength={80}
          required
        />
      </SettingCard>

      <SettingCard
        id="email-title"
        title="Email"
        description="The address you use to sign in to Hornet. Teammates invite you to workspaces with it."
        footer={
          emailChanged
            ? "Enter your current password to confirm."
            : "We’ll ask for your password before changing it."
        }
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
        action={
          <Button
            type="submit"
            size="sm"
            aria-label="Save email"
            disabled={changeEmail.isPending || !emailChanged || emailPassword.length === 0}
          >
            {changeEmail.isPending ? "Saving…" : "Save"}
          </Button>
        }
      >
        <Label htmlFor="settings-email" className="sr-only">
          Email
        </Label>
        <Input
          id="settings-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        {emailChanged ? (
          <>
            <Label htmlFor="settings-email-password" className="sr-only">
              Current password
            </Label>
            <Input
              id="settings-email-password"
              type="password"
              autoComplete="current-password"
              placeholder="Current password"
              value={emailPassword}
              onChange={(event) => setEmailPassword(event.target.value)}
              required
            />
          </>
        ) : null}
      </SettingCard>

      <SettingCard
        id="password-title"
        title="Password"
        description="Changing your password signs out every other device. This one stays signed in."
        footer={mismatch ? "Passwords don’t match." : "Please use at least 8 characters."}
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
        action={
          <Button
            type="submit"
            size="sm"
            aria-label="Save password"
            disabled={
              changePassword.isPending ||
              mismatch ||
              newPassword.length < 8 ||
              currentPassword.length === 0
            }
          >
            {changePassword.isPending ? "Saving…" : "Save"}
          </Button>
        }
      >
        <Label htmlFor="settings-current-password" className="sr-only">
          Current password
        </Label>
        <Input
          id="settings-current-password"
          type="password"
          autoComplete="current-password"
          placeholder="Current password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
        <Label htmlFor="settings-new-password" className="sr-only">
          New password
        </Label>
        <Input
          id="settings-new-password"
          type="password"
          autoComplete="new-password"
          placeholder="New password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          minLength={8}
          maxLength={128}
        />
        <Label htmlFor="settings-confirm-password" className="sr-only">
          Confirm new password
        </Label>
        <Input
          id="settings-confirm-password"
          type="password"
          autoComplete="new-password"
          placeholder="Confirm new password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          aria-invalid={mismatch || undefined}
        />
      </SettingCard>

      <SettingCard
        id="user-id-title"
        title="User ID"
        description="This is your user ID within Hornet."
        footer="Include it when you report a problem with your account."
      >
        <div className="inline-flex h-11 items-center gap-3 rounded-sm border border-input bg-card pr-1.5 pl-3">
          <code className="font-mono text-sm">{user.id}</code>
          <button
            type="button"
            onClick={() => void copyId()}
            aria-label={copied ? "Copied" : "Copy user ID"}
            title="Copy"
            className="grid size-8 place-items-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          </button>
        </div>
      </SettingCard>

      <SettingCard
        id="sign-out-title"
        title="Sign Out Everywhere"
        description="End every session on every device, including this one. Use it if you signed in somewhere you no longer have access to."
        danger
        action={
          <Button
            type="button"
            size="sm"
            variant="destructive"
            className="bg-destructive text-white hover:bg-destructive/90"
            disabled={logoutAll.isPending}
            onClick={() =>
              logoutAll.mutate(undefined, {
                onSuccess: () => {
                  toast.success("Signed out on every device");
                  queryClient.clear();
                  router.push("/login");
                },
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {logoutAll.isPending ? "Signing out…" : "Sign out of all devices"}
          </Button>
        }
      />
    </div>
  );
}
