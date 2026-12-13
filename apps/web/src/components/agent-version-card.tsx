"use client";

import { Button } from "@hornet/ui/components/button";
import { Copy, Lock } from "lucide-react";

import type { AgentVersion } from "@/components/agent-version-form";
import { maskConfig } from "@/lib/agent-config";
import { formatDateTime } from "@/lib/format";

const display = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

/** One agent version, readable at a glance. Header values are never shown. */
export function AgentVersionCard({
  version,
  latest,
  canWrite,
  onDuplicate,
}: {
  version: AgentVersion;
  latest: boolean;
  canWrite: boolean;
  onDuplicate: () => void;
}) {
  const { endpoint, headers, notes, ...details } = version.config;
  const headerNames =
    headers && typeof headers === "object" && !Array.isArray(headers)
      ? Object.keys(headers as Record<string, unknown>)
      : [];

  return (
    <article
      className="rounded-lg border border-border bg-card p-4"
      aria-label={`Version ${version.version}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-medium">v{version.version}</span>
          {latest ? (
            <span className="rounded-sm border border-border px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
              Latest
            </span>
          ) : null}
          <span className="text-xs text-muted-foreground">{formatDateTime(version.createdAt)}</span>
        </div>
        {canWrite ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={onDuplicate}
            aria-label={`Start a new version from v${version.version}`}
          >
            <Copy data-icon="inline-start" />
            Use as starting point
          </Button>
        ) : null}
      </div>

      {typeof notes === "string" && notes ? <p className="mt-2 text-sm">{notes}</p> : null}

      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
          <dt className="w-20 shrink-0 text-xs text-muted-foreground sm:pt-0.5">Endpoint</dt>
          <dd className="min-w-0 font-mono text-[0.8125rem] break-all">
            {typeof endpoint === "string" ? endpoint : "—"}
          </dd>
        </div>
        {headerNames.length > 0 ? (
          <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
            <dt className="w-20 shrink-0 text-xs text-muted-foreground sm:pt-0.5">Headers</dt>
            <dd className="flex flex-wrap gap-1.5">
              {headerNames.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs"
                >
                  <Lock className="size-3 text-muted-foreground" aria-hidden="true" />
                  {name}
                  <span className="sr-only">(value hidden)</span>
                </span>
              ))}
            </dd>
          </div>
        ) : null}
        {Object.keys(details).length > 0 ? (
          <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
            <dt className="w-20 shrink-0 text-xs text-muted-foreground sm:pt-0.5">Details</dt>
            <dd className="flex min-w-0 flex-wrap gap-1.5">
              {Object.entries(details).map(([key, value]) => (
                <span
                  key={key}
                  className="max-w-full truncate rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs"
                  title={`${key}: ${display(value)}`}
                >
                  <span className="text-muted-foreground">{key}:</span> {display(value)}
                </span>
              ))}
            </dd>
          </div>
        ) : null}
      </dl>

      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          View JSON
        </summary>
        <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all">
          {JSON.stringify(maskConfig(version.config), null, 2)}
        </pre>
      </details>
    </article>
  );
}
