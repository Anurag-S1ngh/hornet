const tones: Record<string, string> = {
  draft: "border-foreground/10 bg-muted text-muted-foreground",
  pending: "border-foreground/10 bg-muted text-muted-foreground",
  queued: "border-blue-500/15 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  running: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  evaluating: "border-blue-500/15 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  cancelling: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  succeeded: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  completed: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  improved: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  failed: "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300",
  regressed: "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300",
  cancelled: "border-foreground/10 bg-muted text-muted-foreground",
  skipped: "border-foreground/10 bg-muted text-muted-foreground",
  inconclusive: "border-foreground/10 bg-muted text-muted-foreground",
  unchanged: "border-foreground/10 bg-muted text-muted-foreground",
};

/** `status` picks the colour; `label` overrides the text when the raw status would read wrong. */
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[0.75rem] leading-none font-medium ${
        tones[status] ?? "border-foreground/10 bg-muted text-muted-foreground"
      }`}
    >
      <span
        className={`size-1.5 rounded-full bg-current ${status === "running" || status === "evaluating" ? "animate-pulse" : ""}`}
        aria-hidden="true"
      />
      {label ?? status.replaceAll("_", " ")}
    </span>
  );
}
