"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { Textarea } from "@hornet/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { Check, FileUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { JsonEditor, parseJson } from "@/components/json-editor";
import {
  type DatasetItem,
  diffItems,
  type ImportResult,
  type ItemRow,
  itemToRow,
  newRowId,
  nextExternalId,
  parseImport,
  rowToItem,
  validateRows,
} from "@/lib/dataset-items";
import { useTRPC } from "@/utils/trpc";

const PAGE = 50;

function preview(text: string) {
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

/** Edit a dataset's next version as a table, starting from the latest version; import files or paste JSON. */
export function DatasetVersionEditor({
  datasetId,
  pending,
  onCreate,
  onCancel,
}: {
  datasetId: string;
  pending: boolean;
  onCreate: (items: DatasetItem[]) => void;
  onCancel: () => void;
}) {
  const trpc = useTRPC();
  const versions = useQuery(trpc.datasets.listVersions.queryOptions({ datasetId }));
  const sorted = useMemo(
    () => [...(versions.data ?? [])].sort((a, b) => b.version - a.version),
    [versions.data],
  );
  const nextVersion = (sorted[0]?.version ?? 0) + 1;

  const [baseId, setBaseId] = useState<string | null>(null);
  const effectiveBase = baseId ?? sorted[0]?.id ?? "blank";
  const baseItems = useQuery(
    trpc.datasets.listItems.queryOptions(
      { id: effectiveBase },
      { enabled: effectiveBase !== "blank" },
    ),
  );

  const base: DatasetItem[] = useMemo(
    () =>
      effectiveBase === "blank"
        ? []
        : (baseItems.data ?? []).map((item) => ({
            externalId: item.externalId,
            input: item.input,
            ...(item.expected !== null && item.expected !== undefined
              ? { expected: item.expected }
              : {}),
            ...(item.metadata && Object.keys(item.metadata).length > 0
              ? { metadata: item.metadata }
              : {}),
          })),
    [effectiveBase, baseItems.data],
  );

  const [rows, setRows] = useState<ItemRow[] | null>(null);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    const ready = effectiveBase === "blank" || baseItems.isSuccess;
    if (ready && loadedFor.current !== effectiveBase && !versions.isLoading) {
      loadedFor.current = effectiveBase;
      setRows(base.map(itemToRow));
      setEditing(null);
    }
  }, [effectiveBase, baseItems.isSuccess, base, versions.isLoading]);

  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [mode, setMode] = useState<"table" | "json">("table");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<(ImportResult & { name: string }) | null>(
    null,
  );
  const fileInput = useRef<HTMLInputElement>(null);

  const list = rows ?? [];
  const errors = validateRows(list);
  const errorCount = Object.keys(errors).length;
  const items = errorCount === 0 ? list.map(rowToItem) : null;
  const diff = items ? diffItems(base, items) : null;
  const unchanged = diff !== null && diff.added + diff.changed + diff.removed === 0;
  const baseById = useMemo(() => new Map(base.map((item) => [item.externalId, item])), [base]);

  const visible = list.filter((row) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return [row.externalId, row.input, row.expected].some((cell) => cell.toLowerCase().includes(q));
  });

  function rowState(row: ItemRow): "new" | "edited" | null {
    const old = baseById.get(row.externalId.trim());
    if (!old) return "new";
    if (errors[row.rowId]) return null;
    const item = rowToItem(row);
    return JSON.stringify([old.input, old.expected ?? null, old.metadata ?? {}]) ===
      JSON.stringify([item.input, item.expected ?? null, item.metadata ?? {}])
      ? null
      : "edited";
  }

  function update(rowId: string, patch: Partial<ItemRow>) {
    setRows((current) =>
      (current ?? []).map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  }

  function addCase() {
    const row: ItemRow = {
      rowId: newRowId(),
      externalId: nextExternalId(list),
      input: "",
      expected: "",
      metadata: "",
    };
    setRows([...list, row]);
    setEditing(row.rowId);
    setQuery("");
    setShown(Math.max(shown, list.length + 1));
  }

  async function readFile(file: File) {
    const text = await file.text();
    setPendingImport({ ...parseImport(text, file.name), name: file.name });
  }

  function applyImport(replace: boolean) {
    if (!pendingImport) return;
    const incoming = pendingImport.items.map(itemToRow);
    if (replace) setRows(incoming);
    else {
      const byId = new Map(incoming.map((row) => [row.externalId, row]));
      const kept = list.map((row) => byId.get(row.externalId.trim()) ?? row);
      const existing = new Set(list.map((row) => row.externalId.trim()));
      setRows([...kept, ...incoming.filter((row) => !existing.has(row.externalId))]);
    }
    setPendingImport(null);
  }

  function switchMode(next: "table" | "json") {
    if (next === mode) return;
    if (next === "json") {
      setJsonText(JSON.stringify(list.map(rowToItem), null, 2));
      setJsonError(null);
      setMode("json");
      return;
    }
    const parsed = parseJson(jsonText);
    const result = parsed.ok ? parseImport(jsonText, "pasted.json") : null;
    if (!result || result.errors.length > 0) {
      setJsonError(result?.errors[0] ?? "The JSON isn't valid. Expected an array of cases.");
      return;
    }
    setRows(result.items.map(itemToRow));
    setJsonError(null);
    setMode("table");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "json") {
      const result = parseImport(jsonText, "pasted.json");
      if (result.errors.length > 0 || result.items.length === 0) {
        setJsonError(result.errors[0] ?? "Add at least one case.");
        return;
      }
      const asRows = result.items.map(itemToRow);
      if (Object.keys(validateRows(asRows)).length > 0) {
        setRows(asRows);
        setMode("table");
        return;
      }
      onCreate(result.items);
      return;
    }
    if (items && items.length > 0 && !unchanged) onCreate(items);
  }

  const loading =
    versions.isLoading || (effectiveBase !== "blank" && baseItems.isLoading) || rows === null;
  const id = (suffix: string) => `dataset-${datasetId}-${suffix}`;

  return (
    <form
      onSubmit={submit}
      className="mt-5 space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
      noValidate
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-base font-medium">New version · v{nextVersion}</p>
          <p className="text-xs text-muted-foreground">
            Versions are immutable. Experiments keep pointing at the exact cases they ran on.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {sorted.length > 0 ? (
            <div className="flex items-center gap-2">
              <Label htmlFor={id("base")} className="text-xs text-muted-foreground">
                Start from
              </Label>
              <select
                id={id("base")}
                value={effectiveBase}
                onChange={(e) => {
                  setBaseId(e.target.value);
                  setEditing(null);
                  setShown(PAGE);
                }}
                className="field-select h-9 w-auto"
              >
                {sorted.map((v, index) => (
                  <option key={v.id} value={v.id}>
                    v{v.version}
                    {index === 0 ? " (latest)" : ""}
                  </option>
                ))}
                <option value="blank">Blank</option>
              </select>
            </div>
          ) : null}
          <div className="inline-flex rounded-md bg-muted p-0.5" role="group" aria-label="Editor">
            {(["table", "json"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => switchMode(m)}
                className={`h-8 rounded-sm px-3 text-xs font-medium transition-colors ${
                  mode === m
                    ? "bg-background text-foreground ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m === "table" ? "Table" : "JSON"}
              </button>
            ))}
          </div>
        </div>
      </div>
      {jsonError ? (
        <p role="alert" className="text-xs text-destructive">
          {jsonError}
        </p>
      ) : null}

      {loading ? (
        <div
          className="h-40 animate-pulse rounded-md bg-muted"
          aria-busy="true"
          aria-label="Loading cases"
        />
      ) : mode === "json" ? (
        <JsonEditor
          id={id("json")}
          label="Test cases (JSON array)"
          value={jsonText}
          onChange={setJsonText}
          rows={14}
          hint='Each case: { "externalId", "input", "expected"?, "metadata"? }.'
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Search cases"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShown(PAGE);
                }}
                placeholder={`Search ${list.length} case${list.length === 1 ? "" : "s"}`}
                className="pl-9"
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={addCase}>
                <Plus data-icon="inline-start" />
                Add case
              </Button>
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <FileUp data-icon="inline-start" />
                Import file
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept=".json,.jsonl,.ndjson,.csv,application/json,text/csv"
                className="sr-only"
                aria-label="Import test cases from a file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void readFile(file);
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          {pendingImport ? (
            <div
              className="space-y-2 rounded-md border border-border p-3"
              role="region"
              aria-label="Import preview"
            >
              <p className="text-sm">
                <span className="font-medium">{pendingImport.name}</span>:{" "}
                {pendingImport.items.length} case
                {pendingImport.items.length === 1 ? "" : "s"} found
                {pendingImport.errors.length > 0 ? `, ${pendingImport.errors.length} skipped` : ""}.
              </p>
              {pendingImport.errors.length > 0 ? (
                <ul className="max-h-28 list-disc overflow-auto pl-5 text-xs text-destructive">
                  {pendingImport.errors.slice(0, 20).map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pendingImport.items.length === 0}
                  onClick={() => applyImport(false)}
                >
                  Add to cases
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pendingImport.items.length === 0}
                  onClick={() => applyImport(true)}
                >
                  Replace all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPendingImport(null)}
                >
                  Cancel
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                “Add” updates cases with the same ID and appends the rest. JSON, JSONL and CSV
                (columns externalId, input, expected, metadata) are supported.
              </p>
            </div>
          ) : null}

          {list.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No cases yet. Add one, or import a JSON, JSONL or CSV file.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="w-40 px-3 py-2 font-medium">
                      ID
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Input
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Expected
                    </th>
                    <th scope="col" className="w-24 px-3 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.slice(0, shown).map((row) => {
                    const state = rowState(row);
                    const error = errors[row.rowId];
                    if (editing === row.rowId) {
                      return (
                        <tr key={row.rowId} className="bg-muted/30">
                          <td colSpan={4} className="space-y-3 p-3">
                            <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                              <div className="space-y-1">
                                <Label htmlFor={`${row.rowId}-id`} className="text-xs">
                                  ID
                                </Label>
                                <Input
                                  id={`${row.rowId}-id`}
                                  value={row.externalId}
                                  onChange={(e) =>
                                    update(row.rowId, { externalId: e.target.value })
                                  }
                                  className="font-mono text-[0.8125rem]"
                                  autoFocus
                                />
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor={`${row.rowId}-input`} className="text-xs">
                                  Input{" "}
                                  <span className="font-normal text-muted-foreground">
                                    (text or JSON)
                                  </span>
                                </Label>
                                <Textarea
                                  id={`${row.rowId}-input`}
                                  value={row.input}
                                  onChange={(e) => update(row.rowId, { input: e.target.value })}
                                  rows={3}
                                  className="font-mono text-xs"
                                  spellCheck={false}
                                />
                              </div>
                              <div className="space-y-1 sm:col-start-2">
                                <Label htmlFor={`${row.rowId}-expected`} className="text-xs">
                                  Expected{" "}
                                  <span className="font-normal text-muted-foreground">
                                    (optional)
                                  </span>
                                </Label>
                                <Textarea
                                  id={`${row.rowId}-expected`}
                                  value={row.expected}
                                  onChange={(e) => update(row.rowId, { expected: e.target.value })}
                                  rows={2}
                                  className="font-mono text-xs"
                                  spellCheck={false}
                                />
                              </div>
                              <div className="space-y-1 sm:col-start-2">
                                <Label htmlFor={`${row.rowId}-metadata`} className="text-xs">
                                  Metadata{" "}
                                  <span className="font-normal text-muted-foreground">
                                    (optional JSON object)
                                  </span>
                                </Label>
                                <Input
                                  id={`${row.rowId}-metadata`}
                                  value={row.metadata}
                                  onChange={(e) => update(row.rowId, { metadata: e.target.value })}
                                  placeholder='{"difficulty": "hard"}'
                                  className="font-mono text-xs"
                                  spellCheck={false}
                                />
                              </div>
                            </div>
                            {error ? <p className="text-xs text-destructive">{error}</p> : null}
                            <div className="flex justify-end">
                              <Button type="button" size="sm" onClick={() => setEditing(null)}>
                                <Check data-icon="inline-start" />
                                Done
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={row.rowId} className={error ? "bg-destructive/[0.06]" : undefined}>
                        <td className="px-3 py-2 align-top">
                          <span className="font-mono text-xs break-all">
                            {row.externalId || "—"}
                          </span>
                          {state ? (
                            <span className="ml-1.5 rounded-sm bg-muted px-1 py-0.5 text-[0.625rem] text-muted-foreground uppercase">
                              {state}
                            </span>
                          ) : null}
                          {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
                        </td>
                        <td className="px-3 py-2 align-top font-mono text-xs break-all text-muted-foreground">
                          {preview(row.input)}
                        </td>
                        <td className="px-3 py-2 align-top font-mono text-xs break-all text-muted-foreground">
                          {preview(row.expected) || "—"}
                        </td>
                        <td className="px-2 py-1 text-right align-top whitespace-nowrap">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${row.externalId || "case"}`}
                            onClick={() => setEditing(row.rowId)}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${row.externalId || "case"}`}
                            onClick={() => setRows(list.filter((r) => r.rowId !== row.rowId))}
                          >
                            <Trash2 />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {visible.length > shown ? (
                <div className="border-t border-border p-2 text-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShown(shown + PAGE)}
                  >
                    Show {Math.min(PAGE, visible.length - shown)} more of {visible.length - shown}
                  </Button>
                </div>
              ) : null}
              {query && visible.length === 0 ? (
                <p className="p-4 text-center text-sm text-muted-foreground">
                  No cases match “{query}”.
                </p>
              ) : null}
            </div>
          )}
        </>
      )}

      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {mode === "json"
            ? "Switch back to Table to review the changes."
            : errorCount > 0
              ? `${errorCount} case${errorCount === 1 ? " needs" : "s need"} fixing (highlighted).`
              : list.length === 0
                ? "Add at least one case."
                : unchanged
                  ? `Same cases as v${sorted.find((v) => v.id === effectiveBase)?.version}.`
                  : diff
                    ? [
                        diff.added ? `+${diff.added} added` : null,
                        diff.changed ? `${diff.changed} changed` : null,
                        diff.removed ? `${diff.removed} removed` : null,
                        `${diff.total} case${diff.total === 1 ? "" : "s"} in v${nextVersion}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : null}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            <X data-icon="inline-start" />
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={
              pending ||
              loading ||
              (mode === "table" && (errorCount > 0 || list.length === 0 || unchanged))
            }
          >
            {pending ? "Creating…" : `Create v${nextVersion}`}
          </Button>
        </div>
      </div>
    </form>
  );
}
