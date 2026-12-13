"use client";

import { Button } from "@hornet/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import { QueryError } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";
import { formatDateTime } from "@/lib/format";

const PAGE_SIZE = 25;

function formatJson(value: unknown) {
  if (value === null || value === undefined) return "—";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

function VersionItems({ versionId }: { versionId: string }) {
  const trpc = useTRPC();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const items = useQuery(trpc.datasets.listItems.queryOptions({ id: versionId }));

  if (items.isLoading) {
    return (
      <div
        className="h-16 animate-pulse rounded-md bg-muted"
        aria-busy="true"
        aria-label="Loading test cases"
      />
    );
  }

  if (items.isError) {
    return (
      <QueryError
        title="We couldn’t load the test cases"
        error={items.error}
        onRetry={() => void items.refetch()}
        pending={items.isRefetching}
      />
    );
  }

  const rows = items.data ?? [];
  const shown = rows.slice(0, visible);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-md border border-foreground/10 bg-background">
        <table className="w-full min-w-[40rem] text-left text-xs">
          <caption className="sr-only">Test cases in this version</caption>
          <thead className="border-b border-foreground/10 bg-muted/40">
            <tr>
              <th scope="col" className="w-12 px-3 py-2 font-medium">
                #
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                External ID
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Input
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Expected
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-foreground/8 align-top">
            {shown.map((item) => (
              <tr key={item.id}>
                <td className="px-3 py-2 font-mono text-muted-foreground">{item.position + 1}</td>
                <td className="break-all px-3 py-2 font-mono">{item.externalId}</td>
                <td className="px-3 py-2">
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono">
                    {formatJson(item.input)}
                  </pre>
                </td>
                <td className="px-3 py-2">
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono text-muted-foreground">
                    {formatJson(item.expected)}
                  </pre>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs text-muted-foreground" aria-live="polite">
          Showing {shown.length} of {rows.length}
        </p>
        {shown.length < rows.length ? (
          <Button variant="outline" size="sm" onClick={() => setVisible((n) => n + PAGE_SIZE)}>
            Show {Math.min(PAGE_SIZE, rows.length - shown.length)} more
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function DatasetVersions({ datasetId }: { datasetId: string }) {
  const trpc = useTRPC();
  const [openVersion, setOpenVersion] = useState<string | null>(null);
  const versions = useQuery(trpc.datasets.listVersions.queryOptions({ datasetId }));

  if (versions.isLoading) {
    return (
      <div
        className="h-12 animate-pulse rounded-md bg-muted"
        aria-busy="true"
        aria-label="Loading versions"
      />
    );
  }

  if (versions.isError) {
    return (
      <QueryError
        title="We couldn’t load versions"
        error={versions.error}
        onRetry={() => void versions.refetch()}
        pending={versions.isRefetching}
      />
    );
  }

  const list = versions.data ?? [];

  if (list.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No versions yet. Snapshot your test cases into the first version to use this dataset in an
        experiment.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
      {list.map((version) => {
        const open = openVersion === version.id;
        return (
          <li key={version.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm">v{version.version}</span>
                <span
                  className="font-mono text-xs text-muted-foreground"
                  title={`Content hash ${version.contentHash}`}
                >
                  {version.contentHash.slice(0, 10)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-muted-foreground">
                  {formatDateTime(version.createdAt)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={open}
                  onClick={() => setOpenVersion(open ? null : version.id)}
                >
                  {open ? (
                    <ChevronUp data-icon="inline-start" />
                  ) : (
                    <ChevronDown data-icon="inline-start" />
                  )}
                  {open ? "Hide test cases" : "View test cases"}
                </Button>
              </div>
            </div>
            {open ? (
              <div className="mt-3">
                <VersionItems versionId={version.id} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
