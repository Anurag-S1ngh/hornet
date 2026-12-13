import { Button } from "@hornet/ui/components/button";
import { AlertCircle, RotateCcw, type LucideIcon } from "lucide-react";

export function SectionHeading({
  title,
  description,
  count,
  action,
  id,
}: {
  title: string;
  description?: string;
  count?: number;
  action?: React.ReactNode;
  id?: string;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex items-baseline gap-3">
          <h2 id={id} className="font-display text-2xl font-normal tracking-[-0.04em]">
            {title}
          </h2>
          {count !== undefined ? (
            <span className="num text-base text-muted-foreground tabular-nums">
              {String(count).padStart(2, "0")}
            </span>
          ) : null}
        </div>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mt-6 px-6 py-12 text-center sm:py-16">
      <div className="mx-auto flex max-w-md flex-col items-center">
        <span className="grid size-11 place-items-center rounded-md bg-brand/8 text-brand-deep dark:text-brand">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h3 className="mt-5 font-display text-2xl font-normal tracking-[-0.04em]">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
        {action ? <div className="mt-6">{action}</div> : null}
      </div>
    </div>
  );
}

export function QueryError({
  title = "We couldn’t load this data",
  error,
  onRetry,
  pending = false,
}: {
  title?: string;
  error?: { message: string } | null;
  onRetry: () => void;
  pending?: boolean;
}) {
  return (
    <div role="alert" className="mt-6 rounded-lg border border-destructive/25 bg-destructive/5 p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {error?.message ?? "Check your connection and try again."}
          </p>
          <Button className="mt-4" variant="outline" size="sm" onClick={onRetry} disabled={pending}>
            <RotateCcw data-icon="inline-start" />
            {pending ? "Retrying…" : "Try again"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div className="mt-6 space-y-2" aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex h-[4.75rem] items-center gap-4 surface-panel px-4">
          <div className="size-9 animate-pulse rounded-md bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
            <div className="h-2.5 w-2/3 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
