const tones: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  pending: "bg-muted text-muted-foreground",
  queued: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  running: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  evaluating: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  cancelling: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  succeeded: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  completed: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  improved: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  failed: "bg-red-500/10 text-red-600 dark:text-red-400",
  regressed: "bg-red-500/10 text-red-600 dark:text-red-400",
  cancelled: "bg-muted text-muted-foreground",
  skipped: "bg-muted text-muted-foreground",
  inconclusive: "bg-muted text-muted-foreground",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`label-caps inline-flex shrink-0 items-center px-2 py-1 text-[0.625rem] ${
        tones[status] ?? "bg-muted text-muted-foreground"
      }`}
    >
      {status}
    </span>
  );
}
