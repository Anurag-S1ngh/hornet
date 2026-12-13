"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { Textarea } from "@hornet/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { FlaskConical, X } from "lucide-react";
import { useState } from "react";

import { JsonEditor, parseJson } from "@/components/json-editor";
import {
  cleanConfig,
  configProblem,
  DEFAULT_CONFIG,
  type EvaluatorConfig,
  KIND_INFO,
  KIND_ORDER,
  SECRET_PREFIX,
} from "@/lib/evaluator-config";
import { useTRPC } from "@/utils/trpc";

type Latest = { version: number; kind: string; config: EvaluatorConfig } | null;

function KeywordChips({
  id,
  values,
  onChange,
}: {
  id: string;
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  function commit(text: string) {
    const added = text
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v && !values.includes(v));
    if (added.length) onChange([...values, ...added]);
    setDraft("");
  }
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-input bg-transparent px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/50">
      {values.map((value) => (
        <span
          key={value}
          className="inline-flex items-center gap-1 rounded-sm bg-muted px-2 py-0.5 text-xs"
        >
          {value}
          <button
            type="button"
            aria-label={`Remove ${value}`}
            onClick={() => onChange(values.filter((v) => v !== value))}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) =>
          e.target.value.endsWith(",") ? commit(e.target.value) : setDraft(e.target.value)
        }
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(draft);
          } else if (e.key === "Backspace" && !draft && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={() => draft && commit(draft)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          if (/[,\n]/.test(text)) {
            e.preventDefault();
            commit(text.replaceAll("\n", ","));
          }
        }}
        placeholder={values.length ? "Add another…" : "Type a keyword and press Enter"}
        className="min-w-40 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-foreground"
      />
      {children}
    </label>
  );
}

/** Create the next version of an evaluator with fields for its kind, a JSON escape hatch and a dry run. */
export function EvaluatorVersionForm({
  evaluatorId,
  latest,
  pending,
  onCreate,
  onCancel,
}: {
  evaluatorId: string;
  latest: Latest;
  pending: boolean;
  onCreate: (kind: string, config: EvaluatorConfig) => void;
  onCancel: () => void;
}) {
  const trpc = useTRPC();
  const [kind, setKind] = useState(latest?.kind ?? "");
  const [config, setConfig] = useState<EvaluatorConfig>(latest?.config ?? {});
  const [mode, setMode] = useState<"fields" | "json">("fields");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [sampleOutput, setSampleOutput] = useState("");
  const [sampleExpected, setSampleExpected] = useState("");
  const tryVersion = useMutation(trpc.evaluators.tryVersion.mutationOptions());
  // the schema keeps its own text so half-typed JSON isn't thrown away
  const schemaTextFor = (c: EvaluatorConfig) => JSON.stringify(c.schema ?? {}, null, 2);
  const [schemaText, setSchemaText] = useState(() => schemaTextFor(latest?.config ?? {}));

  const id = (suffix: string) => `evaluator-${evaluatorId}-${suffix}`;
  const set = (patch: EvaluatorConfig) => setConfig((current) => ({ ...current, ...patch }));
  const nextVersion = (latest?.version ?? 0) + 1;

  function pickKind(next: string) {
    if (next === kind) return;
    setKind(next);
    const nextConfig = latest?.kind === next ? latest.config : (DEFAULT_CONFIG[next] ?? {});
    setConfig(nextConfig);
    setSchemaText(schemaTextFor(nextConfig));
    tryVersion.reset();
    setMode("fields");
  }

  function currentConfig(): EvaluatorConfig | null {
    if (mode === "fields") return cleanConfig(kind, config);
    const parsed = parseJson(jsonText);
    if (
      !parsed.ok ||
      typeof parsed.value !== "object" ||
      parsed.value === null ||
      Array.isArray(parsed.value)
    ) {
      return null;
    }
    return parsed.value as EvaluatorConfig;
  }

  function switchMode(next: "fields" | "json") {
    if (next === mode) return;
    if (next === "json") {
      setJsonText(JSON.stringify(cleanConfig(kind, config), null, 2));
      setJsonError(null);
      setMode("json");
      return;
    }
    const parsed = currentConfig();
    if (!parsed) {
      setJsonError("The config must be a JSON object.");
      return;
    }
    setConfig(parsed);
    setSchemaText(schemaTextFor(parsed));
    setJsonError(null);
    setMode("fields");
  }

  const final = kind ? currentConfig() : null;
  const problem = !kind
    ? "Choose what kind of check this is."
    : !final
      ? "The config must be a JSON object."
      : configProblem(kind, final);
  const unchanged =
    latest !== null &&
    final !== null &&
    kind === latest.kind &&
    JSON.stringify(final) === JSON.stringify(cleanConfig(kind, latest.config));

  function parseSample(text: string): unknown {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const parsed = parseJson(trimmed);
    return parsed.ok ? parsed.value : text;
  }

  function runSample() {
    if (!final || problem) return;
    tryVersion.mutate({
      evaluatorId,
      kind,
      config: final,
      sample: {
        input: null,
        expected: parseSample(sampleExpected),
        output: parseSample(sampleOutput),
      },
    });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (final && !problem && !unchanged) onCreate(kind, final);
  }

  const values = Array.isArray(config.values) ? (config.values as string[]) : [];
  const timeoutSeconds =
    typeof config.timeoutMs === "number" ? String(Math.round(config.timeoutMs / 1000)) : "";
  const setTimeoutSeconds = (text: string) =>
    set({
      timeoutMs: text.trim() && Number(text) > 0 ? Math.round(Number(text) * 1000) : undefined,
    });
  const result = tryVersion.data;

  return (
    <form
      onSubmit={submit}
      className="space-y-5 rounded-md border border-border bg-card p-4"
      noValidate
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-base font-medium">New version · v{nextVersion}</p>
        {latest ? (
          <p className="text-xs text-muted-foreground">
            Starts from v{latest.version}. Saved versions never change.
          </p>
        ) : null}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Kind</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {KIND_ORDER.map((entry) => {
            const info = KIND_INFO[entry]!;
            const active = kind === entry;
            return (
              <label
                key={entry}
                className={`cursor-pointer rounded-md border p-3 transition-colors ${
                  active
                    ? "border-foreground/60 bg-muted/60"
                    : "border-border hover:border-foreground/30"
                }`}
              >
                <input
                  type="radio"
                  name={id("kind")}
                  value={entry}
                  checked={active}
                  onChange={() => pickKind(entry)}
                  className="sr-only"
                />
                <span className="block text-sm font-medium">{info.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{info.blurb}</span>
              </label>
            );
          })}
        </div>
        {kind ? (
          <p className="mt-2 text-xs text-muted-foreground">{KIND_INFO[kind]?.scoring}</p>
        ) : null}
      </fieldset>

      {kind ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Settings</p>
            <div
              className="inline-flex rounded-md bg-muted p-0.5"
              role="group"
              aria-label="Settings editor"
            >
              {(["fields", "json"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => switchMode(m)}
                  className={`h-7 rounded-sm px-3 text-xs font-medium transition-colors ${
                    mode === m
                      ? "bg-background text-foreground ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m === "fields" ? "Fields" : "JSON"}
                </button>
              ))}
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
              rows={10}
            />
          ) : kind === "exact_match" ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Compares the output with each case’s expected value.
              </p>
              <Toggle
                checked={config.caseSensitive !== false}
                onChange={(v) => set({ caseSensitive: v })}
              >
                Match upper/lower case exactly
              </Toggle>
              <Toggle checked={config.trim === true} onChange={(v) => set({ trim: v })}>
                Ignore spaces at the start and end
              </Toggle>
            </div>
          ) : kind === "contains" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={id("value")}>Text to look for</Label>
                <Input
                  id={id("value")}
                  value={typeof config.value === "string" ? config.value : ""}
                  onChange={(e) => set({ value: e.target.value })}
                  placeholder="Leave empty to use each case’s expected value"
                />
              </div>
              <Toggle
                checked={config.caseSensitive !== false}
                onChange={(v) => set({ caseSensitive: v })}
              >
                Match upper/lower case exactly
              </Toggle>
            </div>
          ) : kind === "keywords" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={id("keywords")}>Keywords</Label>
                <KeywordChips
                  id={id("keywords")}
                  values={values}
                  onChange={(next) => set({ values: next })}
                />
                <p className="text-xs text-muted-foreground">
                  Press Enter or comma to add. Pasting a comma-separated list adds them all.
                </p>
              </div>
              <Toggle
                checked={config.caseSensitive !== false}
                onChange={(v) => set({ caseSensitive: v })}
              >
                Match upper/lower case exactly
              </Toggle>
            </div>
          ) : kind === "json_schema" ? (
            <JsonEditor
              id={id("schema")}
              label="Schema"
              rows={10}
              value={schemaText}
              onChange={(text) => {
                setSchemaText(text);
                const parsed = parseJson(text);
                set({ schema: parsed.ok ? parsed.value : null });
              }}
              hint="JSON Schema the output must satisfy, e.g. required fields and their types."
            />
          ) : kind === "llm_judge" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={id("prompt")}>Grading instructions</Label>
                <Textarea
                  id={id("prompt")}
                  rows={5}
                  value={typeof config.prompt === "string" ? config.prompt : ""}
                  onChange={(e) => set({ prompt: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  The judge also sees the case’s input, expected value and the agent’s output.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor={id("model")}>Model</Label>
                  <Input
                    id={id("model")}
                    value={typeof config.model === "string" ? config.model : ""}
                    onChange={(e) => set({ model: e.target.value })}
                    placeholder="Worker default"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={id("scale")}>Judge answers on</Label>
                  <select
                    id={id("scale")}
                    value={config.scale === "0-100" ? "0-100" : "0-1"}
                    onChange={(e) => set({ scale: e.target.value })}
                    className="field-select"
                  >
                    <option value="0-1">0 to 1</option>
                    <option value="0-100">0 to 100</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={id("timeout")}>Timeout (seconds)</Label>
                  <Input
                    id={id("timeout")}
                    type="number"
                    min={1}
                    value={timeoutSeconds}
                    onChange={(e) => setTimeoutSeconds(e.target.value)}
                    placeholder="Default"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Uses the model set on the worker (LLM_JUDGE_BASE_URL, LLM_JUDGE_MODEL); any
                OpenAI-compatible API works, including a local Ollama.
              </p>
            </div>
          ) : kind === "custom_http" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={id("endpoint")}>Endpoint URL</Label>
                <Input
                  id={id("endpoint")}
                  type="url"
                  value={typeof config.endpoint === "string" ? config.endpoint : ""}
                  onChange={(e) => set({ endpoint: e.target.value })}
                  placeholder="https://evals.example.com/score"
                  className="font-mono text-[0.8125rem]"
                />
                <p className="text-xs text-muted-foreground">
                  Receives {"{ input, expected, output, metadata }"} as a POST and returns{" "}
                  {"{ score: 0–1, reason }"} (or {"{ passed: true }"}).
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
                <div className="space-y-1.5">
                  <Label htmlFor={id("auth")}>
                    Bearer token variable{" "}
                    <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id={id("auth")}
                    value={typeof config.authEnv === "string" ? config.authEnv : ""}
                    onChange={(e) => set({ authEnv: e.target.value })}
                    placeholder={`${SECRET_PREFIX}GRADER`}
                    className="font-mono text-[0.8125rem]"
                  />
                  <p className="text-xs text-muted-foreground">
                    Name of a worker environment variable; its value is sent as the token, never
                    stored here.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={id("timeout")}>Timeout (seconds)</Label>
                  <Input
                    id={id("timeout")}
                    type="number"
                    min={1}
                    value={timeoutSeconds}
                    onChange={(e) => setTimeoutSeconds(e.target.value)}
                    placeholder="15"
                  />
                </div>
              </div>
            </div>
          ) : null}

          <details
            className="rounded-md border border-border"
            open={kind === "custom_http" || undefined}
          >
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
              {kind === "custom_http" ? "Test connection" : "Try it on a sample"}
            </summary>
            <div className="space-y-3 border-t border-border p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={id("sample-output")} className="text-xs">
                    Agent output
                  </Label>
                  <Textarea
                    id={id("sample-output")}
                    rows={3}
                    value={sampleOutput}
                    onChange={(e) => setSampleOutput(e.target.value)}
                    placeholder='Text or JSON, e.g. {"intent": "refund"}'
                    className="font-mono text-xs"
                    spellCheck={false}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={id("sample-expected")} className="text-xs">
                    Expected <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Textarea
                    id={id("sample-expected")}
                    rows={3}
                    value={sampleExpected}
                    onChange={(e) => setSampleExpected(e.target.value)}
                    className="font-mono text-xs"
                    spellCheck={false}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={runSample}
                  disabled={Boolean(problem) || tryVersion.isPending}
                >
                  <FlaskConical data-icon="inline-start" />
                  {tryVersion.isPending
                    ? "Running…"
                    : kind === "custom_http"
                      ? "Send test request"
                      : "Run check"}
                </Button>
                <p className="text-sm" aria-live="polite">
                  {tryVersion.isError ? (
                    <span className="text-destructive">{tryVersion.error.message}</span>
                  ) : result ? (
                    <span className={result.status === "succeeded" ? "" : "text-destructive"}>
                      {result.status === "succeeded"
                        ? `Score ${result.score?.toFixed(2)}`
                        : result.status === "skipped"
                          ? "Skipped"
                          : "Couldn’t score"}{" "}
                      · {result.reason}{" "}
                      <span className="text-muted-foreground">· {result.latencyMs} ms</span>
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
          </details>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {problem ??
            (unchanged
              ? `Same settings as v${latest?.version}.`
              : `Ready to save as v${nextVersion}.`)}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || Boolean(problem) || unchanged}>
            {pending ? "Creating…" : `Create v${nextVersion}`}
          </Button>
        </div>
      </div>
    </form>
  );
}
