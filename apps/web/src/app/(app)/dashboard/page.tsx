"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { DotChart } from "@/components/dot-matrix";
import { useTRPC } from "@/utils/trpc";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const BUCKETS = 12;

function weeklyBuckets(dates: string[]) {
  const now = Date.now();
  const start = now - BUCKETS * WEEK_MS;
  const buckets = Array.from({ length: BUCKETS }, () => 0);

  for (const iso of dates) {
    const time = new Date(iso).getTime();
    if (Number.isNaN(time) || time < start) {
      continue;
    }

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
}: {
  label: string;
  value: number;
  values: number[];
  tone: "blue" | "amber" | "violet";
}) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <p className="label-caps">{label}</p>
        <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums">{value}</p>
      </div>
      <div className="h-12" aria-hidden>
        <DotChart values={values} tone={tone} />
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
  const owned = items.filter((workspace) => workspace.role === "owner");
  const shared = items.filter((workspace) => workspace.role !== "owner");
  const created = weeklyBuckets(items.map((workspace) => workspace.createdAt));

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createWorkspace.mutate(
      { name, description: description || null },
      {
        onSuccess: () => {
          toast.success("Workspace created");
          setName("");
          setDescription("");
          setShowForm(false);
          queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <div className="space-y-12">
      <section>
        <p className="label-caps">Overview</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-6">
          <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-6xl">
            Workspaces
          </h1>
          <Button
            variant={showForm ? "outline" : "default"}
            size="lg"
            onClick={() => setShowForm((open) => !open)}
          >
            <Plus data-icon="inline-start" />
            {showForm ? "Cancel" : "New workspace"}
          </Button>
        </div>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
          A workspace groups projects, datasets, agents, and experiments. Every member of a
          workspace shares its projects.
        </p>
      </section>

      <section aria-label="Workspace statistics" className="grid border-y border-foreground/10">
        <div className="grid divide-y divide-foreground/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <StatBlock label="Workspaces" value={items.length} values={created} tone="blue" />
          <StatBlock
            label="Owned by you"
            value={owned.length}
            values={weeklyBuckets(owned.map((workspace) => workspace.createdAt))}
            tone="amber"
          />
          <StatBlock
            label="Shared with you"
            value={shared.length}
            values={weeklyBuckets(shared.map((workspace) => workspace.createdAt))}
            tone="violet"
          />
        </div>
      </section>

      {showForm ? (
        <form
          onSubmit={handleCreate}
          className="grid gap-4 border border-foreground/10 bg-card p-6 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="workspace-name">Name</Label>
            <Input
              id="workspace-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Acme evaluation"
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="workspace-description">Description</Label>
            <Input
              id="workspace-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional"
              maxLength={500}
            />
          </div>
          <Button type="submit" size="lg" disabled={createWorkspace.isPending}>
            {createWorkspace.isPending ? "Creating..." : "Create"}
          </Button>
        </form>
      ) : null}

      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl tracking-tight">All workspaces</h2>
          <p className="label-caps">{items.length} total</p>
        </div>

        {workspaces.isLoading ? (
          <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading workspaces">
            {[0, 1, 2].map((row) => (
              <div key={row} className="h-16 animate-pulse bg-muted" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-6 border border-foreground/10 bg-card px-6 py-14 text-center">
            <h3 className="font-display text-2xl tracking-tight">No workspaces yet</h3>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              Create your first workspace to group projects and start evaluating agents.
            </p>
            <Button className="mt-6" size="lg" onClick={() => setShowForm(true)}>
              <Plus data-icon="inline-start" />
              New workspace
            </Button>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-foreground/10 border-y border-foreground/10">
            {items.map((workspace) => (
              <li key={workspace.id}>
                <Link
                  href={`/w/${workspace.id}`}
                  className="group flex items-center justify-between gap-6 px-2 py-5 transition-colors hover:bg-accent/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="truncate font-display text-xl tracking-tight">
                        {workspace.name}
                      </span>
                      <span className="label-caps shrink-0 text-[0.625rem]">{workspace.role}</span>
                    </div>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {workspace.description ?? "No description"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-6">
                    <span className="hidden font-mono text-xs text-muted-foreground sm:block">
                      {new Date(workspace.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                    <ArrowUpRight
                      className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
