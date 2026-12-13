"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { Textarea } from "@hornet/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Plus,
  Plug,
  X,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

import { JsonEditor, parseJson } from "@/components/json-editor";
import {
  type AgentConfigForm,
  configToForm,
  describeChanges,
  DETAIL_SUGGESTIONS,
  type DetailKind,
  emptyForm,
  formToConfig,
  hasErrors,
  isPrivateEndpoint,
  newRowId,
  validateForm,
} from "@/lib/agent-config";
import { useTRPC } from "@/utils/trpc";

export type AgentVersion = {
  id: string;
  version: number;
  config: Record<string, unknown>;
  createdAt: string;
};

const KIND_LABELS: Record<DetailKind, string> = {
  text: "Text",
  number: "Number",
  boolean: "Yes / no",
  json: "JSON",
};
const SAMPLE_INPUT = JSON.stringify(
  { message: "Hello from Hornet. This is a connection test." },
  null,
  2,
);

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

function SectionTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/**
 * Create an agent version from fields instead of raw JSON. Starts from the latest version (or any
 * version, or blank), shows what will change, and can test the endpoint before saving.
 */
export function AgentVersionForm({
  agentId,
  versions,
  initialBaseId,
  pending,
  onCreate,
  onCancel,
}: {
  agentId: string;
  versions: AgentVersion[];
  /** version id to start from, or "blank" */
  initialBaseId: string;
  pending: boolean;
  onCreate: (config: Record<string, unknown> & { endpoint: string }) => void;
  onCancel: () => void;
}) {
  const trpc = useTRPC();
  const sorted = useMemo(() => [...versions].sort((a, b) => b.version - a.version), [versions]);
  const nextVersion = (sorted[0]?.version ?? 0) + 1;

  const [baseId, setBaseId] = useState(initialBaseId);
  const base = sorted.find((v) => v.id === baseId) ?? null;
  const [form, setForm] = useState<AgentConfigForm>(() =>
    base ? configToForm(base.config) : emptyForm(),
  );
  const [mode, setMode] = useState<"form" | "json">("form");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [touched, setTouched] = useState(false);
  const [sampleInput, setSampleInput] = useState(SAMPLE_INPUT);
  const test = useMutation(trpc.agents.testEndpoint.mutationOptions());

  const errors = validateForm(form);
  const invalid = hasErrors(errors);
  const config = invalid ? null : formToConfig(form);
  const changes = config ? describeChanges(base?.config ?? null, config) : [];
  const unchanged = base !== null && config !== null && changes.length === 0;
  const privateHost = !errors.endpoint && isPrivateEndpoint(form.endpoint);
  const showErrors = touched || form.endpoint !== "";

  function update(next: Partial<AgentConfigForm>) {
    setForm((current) => ({ ...current, ...next }));
    if ("endpoint" in next || "headers" in next) test.reset();
  }

  function startFrom(id: string) {
    setBaseId(id);
    const chosen = sorted.find((v) => v.id === id);
    setForm(chosen ? configToForm(chosen.config) : emptyForm());
    setMode("form");
    setRevealed(new Set());
    test.reset();
  }

  function switchMode(next: "form" | "json") {
    if (next === mode) return;
    if (next === "json") {
      if (invalid) {
        setTouched(true);
        setJsonError("Fix the highlighted fields before switching to JSON.");
        return;
      }
      setJsonText(JSON.stringify(formToConfig(form), null, 2));
      setJsonError(null);
      setMode("json");
      return;
    }
    const parsed = parseJson(jsonText);
    if (
      !parsed.ok ||
      typeof parsed.value !== "object" ||
      parsed.value === null ||
      Array.isArray(parsed.value)
    ) {
      setJsonError('The JSON must be a single object, e.g. { "endpoint": "https://…" }.');
      return;
    }
    setForm(configToForm(parsed.value as Record<string, unknown>));
    setJsonError(null);
    setMode("form");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (mode === "json") {
      const parsed = parseJson(jsonText);
      if (
        !parsed.ok ||
        typeof parsed.value !== "object" ||
        parsed.value === null ||
        Array.isArray(parsed.value)
      ) {
        setJsonError("The JSON must be a single object.");
        return;
      }
      const fromJson = configToForm(parsed.value as Record<string, unknown>);
      if (hasErrors(validateForm(fromJson))) {
        setForm(fromJson);
        setMode("form");
        setJsonError(null);
        return;
      }
      onCreate(formToConfig(fromJson));
      return;
    }
    if (config && !unchanged) onCreate(config);
  }

  function runTest() {
    setTouched(true);
    if (!config) return;
    const parsedInput = parseJson(sampleInput);
    test.mutate({ agentId, config, input: parsedInput.ok ? parsedInput.value : undefined });
  }

  const id = (suffix: string) => `agent-${agentId}-${suffix}`;

  return (
    <form
      onSubmit={submit}
      className="space-y-5 rounded-lg border border-border bg-card p-4 sm:p-5"
      noValidate
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-base font-medium">New version · v{nextVersion}</p>
          <p className="text-xs text-muted-foreground">
            Experiments pin a version, so earlier runs keep pointing at the config they used.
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
                value={baseId}
                onChange={(e) => startFrom(e.target.value)}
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
            {(["form", "json"] as const).map((m) => (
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
                {m === "form" ? "Fields" : "JSON"}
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

      {mode === "json" ? (
        <JsonEditor
          id={id("json")}
          label="Config (JSON)"
          value={jsonText}
          onChange={setJsonText}
          rows={12}
          hint='Needs an "endpoint". "headers" are sent with every request; other keys are kept for reference.'
        />
      ) : (
        <>
          {/* Endpoint */}
          <div className="space-y-2">
            <Label htmlFor={id("endpoint")}>Endpoint URL</Label>
            <Input
              id={id("endpoint")}
              value={form.endpoint}
              onChange={(e) => update({ endpoint: e.target.value })}
              onBlur={() => setTouched(true)}
              placeholder="https://agents.example.com/run"
              className="font-mono text-[0.8125rem]"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={showErrors && Boolean(errors.endpoint)}
              aria-describedby={`${id("endpoint-hint")} ${id("endpoint-error")}`}
            />
            {showErrors ? <FieldError id={id("endpoint-error")} message={errors.endpoint} /> : null}
            <p id={id("endpoint-hint")} className="text-xs text-muted-foreground">
              Hornet sends <code>{"{ taskId, input, expected }"}</code> as a POST for every test
              case and expects <code>{"{ output }"}</code> back.
            </p>
            {privateHost ? (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  This is a private address. The worker only calls it when the server sets{" "}
                  <code>ALLOW_PRIVATE_AGENT_HOSTS=true</code> (development only).
                </span>
              </p>
            ) : null}
          </div>

          {/* Headers */}
          <fieldset className="space-y-2">
            <legend className="sr-only">Headers</legend>
            <SectionTitle
              title="Headers"
              hint="Optional. Sent with every request, e.g. an API key for your agent."
            />
            {form.headers.map((row, index) => {
              const show = revealed.has(row.id);
              const error = errors.headers[row.id];
              return (
                <div key={row.id} className="space-y-1">
                  <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2">
                    <Input
                      aria-label={`Header ${index + 1} name`}
                      value={row.name}
                      onChange={(e) =>
                        update({
                          headers: form.headers.map((h) =>
                            h.id === row.id ? { ...h, name: e.target.value } : h,
                          ),
                        })
                      }
                      placeholder="Authorization"
                      className="font-mono text-[0.8125rem]"
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={Boolean(error)}
                    />
                    <div className="relative">
                      <Input
                        aria-label={`Header ${index + 1} value`}
                        type={show ? "text" : "password"}
                        value={row.value}
                        onChange={(e) =>
                          update({
                            headers: form.headers.map((h) =>
                              h.id === row.id ? { ...h, value: e.target.value } : h,
                            ),
                          })
                        }
                        placeholder="Bearer sk-…"
                        className="pr-10 font-mono text-[0.8125rem]"
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRevealed((current) => {
                            const next = new Set(current);
                            if (next.has(row.id)) next.delete(row.id);
                            else next.add(row.id);
                            return next;
                          })
                        }
                        aria-label={
                          show ? `Hide header ${index + 1} value` : `Show header ${index + 1} value`
                        }
                        className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
                      >
                        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove header ${index + 1}`}
                      onClick={() =>
                        update({ headers: form.headers.filter((h) => h.id !== row.id) })
                      }
                    >
                      <X />
                    </Button>
                  </div>
                  <FieldError id={`${row.id}-error`} message={error} />
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  update({ headers: [...form.headers, { id: newRowId(), name: "", value: "" }] })
                }
              >
                <Plus data-icon="inline-start" />
                Add header
              </Button>
              {!form.headers.some((h) => h.name.toLowerCase() === "authorization") ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    update({
                      headers: [
                        ...form.headers,
                        { id: newRowId(), name: "Authorization", value: "Bearer " },
                      ],
                    })
                  }
                >
                  <KeyRound data-icon="inline-start" />
                  Authorization: Bearer
                </Button>
              ) : null}
            </div>
          </fieldset>

          {/* Details */}
          <fieldset className="space-y-2">
            <legend className="sr-only">Details</legend>
            <SectionTitle
              title="Details"
              hint="Optional. Saved with the version for your reference (model, prompt version…); not sent to the agent."
            />
            <datalist id={id("detail-keys")}>
              {DETAIL_SUGGESTIONS.filter((key) => !form.details.some((d) => d.key === key)).map(
                (key) => (
                  <option key={key} value={key} />
                ),
              )}
            </datalist>
            {form.details.map((row, index) => {
              const error = errors.details[row.id];
              const setRow = (next: Partial<typeof row>) =>
                update({
                  details: form.details.map((d) => (d.id === row.id ? { ...d, ...next } : d)),
                });
              return (
                <div key={row.id} className="space-y-1">
                  <div className="grid grid-cols-[minmax(0,2fr)_7.5rem_minmax(0,3fr)_auto] items-start gap-2">
                    <Input
                      aria-label={`Detail ${index + 1} name`}
                      list={id("detail-keys")}
                      value={row.key}
                      onChange={(e) => setRow({ key: e.target.value })}
                      placeholder="model"
                      className="font-mono text-[0.8125rem]"
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={Boolean(error)}
                    />
                    <select
                      aria-label={`Detail ${index + 1} type`}
                      value={row.kind}
                      onChange={(e) => {
                        const kind = e.target.value as DetailKind;
                        setRow({
                          kind,
                          value:
                            kind === "boolean" ? "true" : row.kind === "boolean" ? "" : row.value,
                        });
                      }}
                      className="field-select"
                    >
                      {(Object.keys(KIND_LABELS) as DetailKind[]).map((kind) => (
                        <option key={kind} value={kind}>
                          {KIND_LABELS[kind]}
                        </option>
                      ))}
                    </select>
                    {row.kind === "boolean" ? (
                      <select
                        aria-label={`Detail ${index + 1} value`}
                        value={row.value}
                        onChange={(e) => setRow({ value: e.target.value })}
                        className="field-select"
                      >
                        <option value="true">Yes (true)</option>
                        <option value="false">No (false)</option>
                      </select>
                    ) : row.kind === "json" ? (
                      <Textarea
                        aria-label={`Detail ${index + 1} value`}
                        value={row.value}
                        onChange={(e) => setRow({ value: e.target.value })}
                        rows={2}
                        className="min-h-11 font-mono text-xs"
                        spellCheck={false}
                        aria-invalid={Boolean(error)}
                      />
                    ) : (
                      <Input
                        aria-label={`Detail ${index + 1} value`}
                        inputMode={row.kind === "number" ? "decimal" : undefined}
                        value={row.value}
                        onChange={(e) => setRow({ value: e.target.value })}
                        placeholder={row.kind === "number" ? "0.2" : "glm-5.3-flash"}
                        className="font-mono text-[0.8125rem]"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={Boolean(error)}
                      />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove detail ${index + 1}`}
                      onClick={() =>
                        update({ details: form.details.filter((d) => d.id !== row.id) })
                      }
                    >
                      <X />
                    </Button>
                  </div>
                  <FieldError id={`${row.id}-error`} message={error} />
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                update({
                  details: [...form.details, { id: newRowId(), key: "", value: "", kind: "text" }],
                })
              }
            >
              <Plus data-icon="inline-start" />
              Add detail
            </Button>
          </fieldset>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor={id("notes")}>
              What changed <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={id("notes")}
              value={form.notes}
              onChange={(e) => update({ notes: e.target.value })}
              rows={2}
              maxLength={500}
              placeholder="e.g. Switch to GLM-5.3-Flash with high reasoning"
              className="min-h-16"
            />
          </div>
        </>
      )}

      {/* Test connection */}
      <div className="space-y-3 rounded-md border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">Test connection</p>
            <p className="text-xs text-muted-foreground">
              Sends one sample request to the endpoint, the same way a run would.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={runTest}
            disabled={test.isPending || mode === "json" || invalid}
          >
            {test.isPending ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Plug data-icon="inline-start" />
            )}
            {test.isPending ? "Testing…" : "Test connection"}
          </Button>
        </div>
        <details>
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
            Sample input
          </summary>
          <div className="mt-2">
            <JsonEditor
              id={id("sample")}
              label="Sent as input"
              value={sampleInput}
              onChange={setSampleInput}
              rows={4}
            />
          </div>
        </details>
        <div aria-live="polite">
          {test.data ? (
            test.data.ok ? (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Connected · {test.data.status} · {test.data.latencyMs} ms
                </p>
                {test.data.outputPreview ? (
                  <pre className="max-h-32 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-all">
                    {test.data.outputPreview}
                  </pre>
                ) : null}
              </div>
            ) : (
              <div className="space-y-1">
                <p className="flex items-start gap-1.5 text-sm text-destructive">
                  <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {test.data.message}
                    {test.data.status && !test.data.message.includes(String(test.data.status))
                      ? ` (HTTP ${test.data.status})`
                      : ""}{" "}
                    · {test.data.latencyMs} ms
                  </span>
                </p>
                {test.data.errorKind === "http_4xx" ? (
                  <p className="text-xs text-muted-foreground">
                    The endpoint is reachable but rejected the request. If it expects a specific
                    input shape, edit the sample input above to match one of your test cases.
                  </p>
                ) : test.data.errorKind === "invalid_output" ? (
                  <p className="text-xs text-muted-foreground">
                    Hornet needs the response to be JSON with an <code>output</code> field, e.g.{" "}
                    <code>{'{ "output": "…" }'}</code>.
                  </p>
                ) : null}
              </div>
            )
          ) : test.error ? (
            <p className="text-sm text-destructive">{test.error.message}</p>
          ) : null}
        </div>
      </div>

      {/* Summary + actions */}
      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-xs text-muted-foreground" aria-live="polite">
          {mode === "json" ? (
            "Switch back to Fields to see what changes."
          ) : invalid ? (
            "Fix the highlighted fields to continue."
          ) : unchanged ? (
            `Nothing differs from v${base?.version} yet.`
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span>{base ? `Changes from v${base.version}:` : "New config:"}</span>
              {changes.map((change) => (
                <span
                  key={change}
                  className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-foreground"
                >
                  {change}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || (mode === "form" && (invalid || unchanged))}>
            {pending ? "Creating…" : `Create v${nextVersion}`}
          </Button>
        </div>
      </div>
    </form>
  );
}
