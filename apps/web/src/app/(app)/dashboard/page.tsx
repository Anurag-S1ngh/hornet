"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, FolderKanban, KeyRound, Plus, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { DotChart } from "@/components/dot-matrix";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { useListFilter, ListFilter } from "@/components/list-filter";
import { useTRPC } from "@/utils/trpc";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const BUCKETS = 12;

function weeklyBuckets(dates: string[]) {
  const now = Date.now();
  const start = now - BUCKETS * WEEK_MS;
  const buckets = Array.from({ length: BUCKETS }, () => 0);

  for (const iso of dates) {
    const time = new Date(iso).getTime();
    if (Number.isNaN(time) || time < start || time > now) continue;
    const index = Math.min(BUCKETS - 1, Math.floor((time - start) / WEEK_MS));
    buckets[index] += 1;
  }

  return buckets;
}

function StatBlock({
  label,
  value,
  values,
  tone,
  icon: Icon,
  loading,
}: {
  label: string;
  value: number;
  values: number[];
  tone: "blue" | "amber" | "violet";
  icon: typeof FolderKanban;
  loading: boolean;
}) {
  return (
    <div className="surface-panel relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="label-caps">{label}</p>
          {loading ? (
            <div className="mt-4 h-9 w-16 animate-pulse rounded bg-muted" aria-hidden="true" />
          ) : (
            <p className="mt-3 text-4xl font-medium tracking-[-0.045em] tabular-nums">{value}</p>
          )}
        </div>
        <span className="grid size-9 place-items-center rounded-md border border-foreground/8 bg-muted/50 text-muted-foreground">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-5 flex items-end justify-between gap-4">
        <p className="text-xs text-muted-foreground">Last 12 weeks</p>
        <div className="h-10 w-28" aria-hidden="true">
          <DotChart values={values} tone={tone} />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const workspaces = useQuery(trpc.workspaces.list.queryOptions());
  const createWorkspace = useMutation(trpc.workspaces.create.mutationOptions());

  const items = workspaces.data ?? [];
  const filter = useListFilter(items, (workspace) => workspace.name);
  const owned = items.filter((workspace) => workspace.role === "owner");
  const shared = items.filter((workspace) => workspace.role !== "owner");
  const created = weeklyBuckets(items.map((workspace) => workspace.createdAt));

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createWorkspace.mutate(
      { name: name.trim(), description: description.trim() || null },
      {
        onSuccess: () => {
          toast.success("Workspace created");
          setName("");
          setDescription("");
          setShowForm(false);
          void queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <div className="space-y-10">
      <section className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label-caps text-brand-deep dark:text-brand">Your evaluation HQ</p>
          <h1 className="mt-3 font-display text-5xl font-semibold leading-[0.95] tracking-[-0.055em] sm:text-6xl">
            Workspaces
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground">
            Bring projects, datasets, agents, and experiments together. Everyone in a workspace
            shares the same source of truth.
          </p>
        </div>
        <Button
          variant={showForm ? "outline" : "default"}
          size="lg"
          onClick={() => setShowForm((open) => !open)}
          aria-expanded={showForm}
          aria-controls="workspace-create-form"
        >
          {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
          {showForm ? "Close form" : "New workspace"}
        </Button>
      </section>

      <section aria-label="Workspace statistics" className="grid gap-3 sm:grid-cols-3">
        <StatBlock
          label="All workspaces"
          value={items.length}
          values={created}
          tone="blue"
          icon={FolderKanban}
          loading={workspaces.isLoading}
        />
        <StatBlock
          label="Owned by you"
          value={owned.length}
          values={weeklyBuckets(owned.map((workspace) => workspace.createdAt))}
          tone="amber"
          icon={KeyRound}
          loading={workspaces.isLoading}
        />
        <StatBlock
          label="Shared with you"
          value={shared.length}
          values={weeklyBuckets(shared.map((workspace) => workspace.createdAt))}
          tone="violet"
          icon={UsersRound}
          loading={workspaces.isLoading}
        />
      </section>

      {showForm ? (
        <form
          id="workspace-create-form"
          onSubmit={handleCreate}
          className="form-panel grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="workspace-name">Workspace name</Label>
            <Input
              id="workspace-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Acme evaluation"
              minLength={2}
              maxLength={80}
              autoFocus
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="workspace-description">
              Description <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="workspace-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What are you evaluating?"
              maxLength={500}
            />
          </div>
          <Button type="submit" disabled={createWorkspace.isPending || name.trim().length < 2}>
            {createWorkspace.isPending ? "Creating…" : "Create workspace"}
          </Button>
          {createWorkspace.error ? (
            <p role="alert" className="text-sm text-destructive lg:col-span-3">
              {createWorkspace.error.message}
            </p>
          ) : null}
        </form>
      ) : null}

      <section aria-labelledby="all-workspaces-title">
        <SectionHeading
          id="all-workspaces-title"
          title="All workspaces"
          count={workspaces.data ? items.length : undefined}
        />
        {workspaces.isLoading ? (
          <ListSkeleton label="Loading workspaces" />
        ) : workspaces.isError ? (
          <QueryError
            error={workspaces.error}
            onRetry={() => void workspaces.refetch()}
            pending={workspaces.isRefetching}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="Create your home base"
            description="Start with a workspace, then add a project to organize your first evaluation."
            action={
              <Button size="lg" onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New workspace
              </Button>
            }
          />
        ) : (
          <>
            {filter.enabled ? (
              <ListFilter
                label="Search workspaces"
                query={filter.query}
                onChange={filter.setQuery}
                shown={filter.filtered.length}
                total={items.length}
              />
            ) : null}
            <ul className="mt-6 space-y-2">
              {filter.filtered.map((workspace) => (
                <li key={workspace.id}>
                  <Link
                    href={`/w/${workspace.id}`}
                    className="group flex items-center gap-4 rounded-lg border border-foreground/8 bg-card p-4 transition-[border-color,background-color,transform] duration-200 hover:-translate-y-px hover:border-brand/35 hover:bg-accent/35 sm:px-5"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-md border border-foreground/8 bg-muted/55 font-mono text-sm text-muted-foreground transition-colors group-hover:border-brand/20 group-hover:bg-brand/8 group-hover:text-brand-deep dark:group-hover:text-brand">
                      {workspace.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="break-words font-display text-lg font-semibold tracking-[-0.025em]">
                          {workspace.name}
                        </span>
                        <span className="rounded-full border border-foreground/8 px-2 py-0.5 font-mono text-[0.625rem] text-muted-foreground uppercase">
                          {workspace.role}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted-foreground">
                        {workspace.description ?? "Projects and evaluation assets for your team."}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <span className="hidden font-mono text-xs text-muted-foreground md:block">
                        {new Date(workspace.createdAt).toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                      <ArrowUpRight
                        className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-deep dark:group-hover:text-brand"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
