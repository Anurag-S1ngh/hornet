/**
 * Agent version config ⇄ form state. A config is `{ endpoint, headers?, notes?, ...details }`; the
 * worker only reads `endpoint` and `headers`, everything else is kept for people (model, provider…).
 */

export type DetailKind = "text" | "number" | "boolean" | "json";
export type HeaderRow = { id: string; name: string; value: string };
export type DetailRow = { id: string; key: string; value: string; kind: DetailKind };
export type AgentConfigForm = {
  endpoint: string;
  headers: HeaderRow[];
  details: DetailRow[];
  notes: string;
};
export type AgentConfig = { endpoint: string; headers?: Record<string, string> } & Record<
  string,
  unknown
>;

/** Set by Hornet on every agent call; overriding them would break retries and deduplication. */
export const RESERVED_HEADERS = ["content-type", "idempotency-key", "x-attempt"];
const RESERVED_KEYS = ["endpoint", "headers", "notes"];
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
export const DETAIL_SUGGESTIONS = [
  "model",
  "provider",
  "reasoning_effort",
  "temperature",
  "prompt_version",
  "max_tokens",
];
export const MASK = "••••••";

let rowId = 0;
export const newRowId = () => `row-${++rowId}`;

export function emptyForm(): AgentConfigForm {
  return { endpoint: "", headers: [], details: [], notes: "" };
}

function detailRow(key: string, value: unknown): DetailRow {
  if (typeof value === "number")
    return { id: newRowId(), key, value: String(value), kind: "number" };
  if (typeof value === "boolean")
    return { id: newRowId(), key, value: String(value), kind: "boolean" };
  if (typeof value === "string") return { id: newRowId(), key, value, kind: "text" };
  return { id: newRowId(), key, value: JSON.stringify(value, null, 2), kind: "json" };
}

export function configToForm(config: Record<string, unknown> | null | undefined): AgentConfigForm {
  if (!config) return emptyForm();
  const { endpoint, headers, notes, ...rest } = config;
  return {
    endpoint: typeof endpoint === "string" ? endpoint : "",
    headers:
      headers && typeof headers === "object" && !Array.isArray(headers)
        ? Object.entries(headers as Record<string, unknown>).map(([name, value]) => ({
            id: newRowId(),
            name,
            value: typeof value === "string" ? value : JSON.stringify(value),
          }))
        : [],
    details: Object.entries(rest).map(([key, value]) => detailRow(key, value)),
    notes: typeof notes === "string" ? notes : "",
  };
}

function detailValue(row: DetailRow): unknown {
  switch (row.kind) {
    case "number":
      return Number(row.value);
    case "boolean":
      return row.value === "true";
    case "json":
      return JSON.parse(row.value);
    default:
      return row.value;
  }
}

/** Builds the config to save. Assumes `validateForm` returned no errors. */
export function formToConfig(form: AgentConfigForm): AgentConfig {
  const config: AgentConfig = { endpoint: form.endpoint.trim() };
  const headers = form.headers.filter((h) => h.name.trim() !== "");
  if (headers.length > 0) {
    config.headers = Object.fromEntries(headers.map((h) => [h.name.trim(), h.value]));
  }
  for (const row of form.details) {
    if (row.key.trim() !== "") config[row.key.trim()] = detailValue(row);
  }
  if (form.notes.trim() !== "") config.notes = form.notes.trim();
  return config;
}

export type FormErrors = {
  endpoint?: string;
  headers: Record<string, string>;
  details: Record<string, string>;
};

export const hasErrors = (errors: FormErrors) =>
  Boolean(errors.endpoint) ||
  Object.keys(errors.headers).length > 0 ||
  Object.keys(errors.details).length > 0;

export function validateForm(form: AgentConfigForm): FormErrors {
  const errors: FormErrors = { headers: {}, details: {} };
  const endpoint = form.endpoint.trim();
  if (endpoint === "") {
    errors.endpoint = "Enter the URL Hornet should POST each test case to.";
  } else {
    let url: URL | null = null;
    try {
      url = new URL(endpoint);
    } catch {
      url = null;
    }
    if (!url || !["http:", "https:"].includes(url.protocol) || /\s/.test(endpoint)) {
      errors.endpoint = "Use a full http:// or https:// URL, e.g. https://agents.example.com/run";
    } else if (url.username || url.password) {
      errors.endpoint = "Don't put credentials in the URL. Add an Authorization header instead.";
    }
  }

  const seenHeaders = new Set<string>();
  for (const row of form.headers) {
    const name = row.name.trim();
    if (name === "" && row.value === "") continue;
    const lower = name.toLowerCase();
    if (name === "") errors.headers[row.id] = "Give this header a name, or remove it.";
    else if (!HEADER_NAME.test(name))
      errors.headers[row.id] =
        "Header names can't contain spaces or : ( ) , / ; < = > ? @ [ \\ ] { }";
    else if (RESERVED_HEADERS.includes(lower))
      errors.headers[row.id] = `${name} is set by Hornet on every request.`;
    else if (seenHeaders.has(lower)) errors.headers[row.id] = `${name} is already set above.`;
    else if (/[\r\n]/.test(row.value))
      errors.headers[row.id] = "Header values must be on one line.";
    seenHeaders.add(lower);
  }

  const seenKeys = new Set<string>();
  for (const row of form.details) {
    const key = row.key.trim();
    if (key === "" && row.value === "") continue;
    if (key === "") errors.details[row.id] = "Give this detail a name, or remove it.";
    else if (RESERVED_KEYS.includes(key))
      errors.details[row.id] = `"${key}" has its own field above.`;
    else if (seenKeys.has(key)) errors.details[row.id] = `"${key}" is already set above.`;
    else if (
      row.kind === "number" &&
      (row.value.trim() === "" || !Number.isFinite(Number(row.value)))
    ) {
      errors.details[row.id] = "Enter a number.";
    } else if (row.kind === "json") {
      try {
        JSON.parse(row.value);
      } catch {
        errors.details[row.id] = "This isn't valid JSON.";
      }
    }
    seenKeys.add(key);
  }
  return errors;
}

/** True for loopback, private and link-local hosts, which need ALLOW_PRIVATE_AGENT_HOSTS on the server. */
export function isPrivateEndpoint(endpoint: string) {
  let host: string;
  try {
    host = new URL(endpoint.trim()).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return false;
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1" ||
    host === "0.0.0.0"
  ) {
    return true;
  }
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p)))
    return host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80");
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

const show = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

/** Human-readable changes from `base` to `next`. Header values are never shown. */
export function describeChanges(base: Record<string, unknown> | null, next: AgentConfig): string[] {
  if (!base) return ["First version"];
  const changes: string[] = [];
  if (base.endpoint !== next.endpoint) changes.push(`endpoint → ${next.endpoint}`);

  const before = (base.headers ?? {}) as Record<string, unknown>;
  const after = next.headers ?? {};
  for (const name of Object.keys(after)) {
    if (!(name in before)) changes.push(`header added: ${name}`);
    else if (before[name] !== after[name]) changes.push(`header value changed: ${name}`);
  }
  for (const name of Object.keys(before))
    if (!(name in after)) changes.push(`header removed: ${name}`);

  const skip = new Set(["endpoint", "headers", "notes"]);
  const keys = new Set([...Object.keys(base), ...Object.keys(next)].filter((k) => !skip.has(k)));
  for (const key of keys) {
    if (!(key in next)) changes.push(`${key} removed`);
    else if (!(key in base)) changes.push(`${key}: ${show(next[key])}`);
    else if (JSON.stringify(base[key]) !== JSON.stringify(next[key]))
      changes.push(`${key}: ${show(base[key])} → ${show(next[key])}`);
  }
  if ((base.notes ?? "") !== (next.notes ?? "") && next.notes) changes.push("notes updated");
  return changes;
}

/** A copy of the config with header values replaced, for display. */
export function maskConfig(config: Record<string, unknown>) {
  const headers = config.headers;
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return config;
  return {
    ...config,
    headers: Object.fromEntries(Object.keys(headers).map((name) => [name, MASK])),
  };
}
