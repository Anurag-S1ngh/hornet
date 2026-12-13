/**
 * Dataset test cases for the version editor: cell text ⇄ values, file import (JSON, JSONL, CSV),
 * validation that mirrors the API, and a diff against the version being edited.
 */

export type DatasetItem = {
  externalId: string;
  input: unknown;
  expected?: unknown;
  metadata?: Record<string, unknown>;
};

/** One editable row. Cells hold text; `toValue` turns it into JSON or a plain string. */
export type ItemRow = {
  rowId: string;
  externalId: string;
  input: string;
  expected: string;
  metadata: string;
};

let next = 0;
export const newRowId = () => `item-${++next}`;

/** Text shown in a cell: strings as-is, everything else as compact JSON. */
export function toCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Cell text → value: valid JSON becomes JSON (objects, numbers, quoted strings); anything else is text. */
export function toValue(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return text;
  }
}

export function itemToRow(item: DatasetItem): ItemRow {
  return {
    rowId: newRowId(),
    externalId: item.externalId,
    input: toCell(item.input),
    expected: toCell(item.expected),
    metadata:
      item.metadata && Object.keys(item.metadata).length > 0 ? JSON.stringify(item.metadata) : "",
  };
}

export function rowToItem(row: ItemRow): DatasetItem {
  const item: DatasetItem = { externalId: row.externalId.trim(), input: toValue(row.input) };
  const expected = toValue(row.expected);
  if (expected !== undefined) item.expected = expected;
  const metadata = toValue(row.metadata);
  if (metadata !== undefined) item.metadata = metadata as Record<string, unknown>;
  return item;
}

/** Per-row problems, keyed by rowId. Mirrors the API so "valid" means the server accepts it. */
export function validateRows(rows: ItemRow[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Map<string, string>();
  for (const row of rows) {
    const id = row.externalId.trim();
    if (id === "") errors[row.rowId] = "Every case needs an ID.";
    else if (id.length > 200) errors[row.rowId] = "IDs can be at most 200 characters.";
    else if (seen.has(id)) errors[row.rowId] = `The ID "${id}" is used twice.`;
    else if (toValue(row.input) === undefined || toValue(row.input) === null) {
      errors[row.rowId] = "Every case needs an input.";
    } else if (row.metadata.trim() !== "") {
      const metadata = toValue(row.metadata);
      if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
        errors[row.rowId] = 'Metadata must be a JSON object, e.g. {"difficulty": "hard"}.';
      }
    }
    if (id !== "") seen.set(id, row.rowId);
  }
  return errors;
}

export type ImportResult = { items: DatasetItem[]; errors: string[] };

const ID_COLUMNS = ["externalid", "external_id", "id"];

function normaliseRecord(
  record: Record<string, unknown>,
  where: string,
  errors: string[],
): DatasetItem | null {
  const lower = Object.fromEntries(Object.entries(record).map(([k, v]) => [k.toLowerCase(), v]));
  const idKey = ID_COLUMNS.find((key) => key in lower);
  const id = idKey ? lower[idKey] : undefined;
  if ((typeof id !== "string" && typeof id !== "number") || String(id).trim() === "") {
    errors.push(`${where}: missing an "externalId" (or "id").`);
    return null;
  }
  if (lower.input === undefined || lower.input === null || lower.input === "") {
    errors.push(`${where}: missing an "input".`);
    return null;
  }
  const item: DatasetItem = { externalId: String(id).trim(), input: lower.input };
  if (lower.expected !== undefined && lower.expected !== "") item.expected = lower.expected;
  if (lower.metadata !== undefined && lower.metadata !== "") {
    if (typeof lower.metadata !== "object" || Array.isArray(lower.metadata)) {
      errors.push(`${where}: "metadata" must be an object.`);
      return null;
    }
    item.metadata = lower.metadata as Record<string, unknown>;
  }
  return item;
}

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** Reads test cases from a .json (array, or { items }), .jsonl or .csv file's text. */
export function parseImport(text: string, filename: string): ImportResult {
  const errors: string[] = [];
  const items: DatasetItem[] = [];
  const lower = filename.toLowerCase();

  if (lower.endsWith(".csv")) {
    const rows = parseCsv(text);
    if (rows.length < 2)
      return { items, errors: ["The CSV needs a header row and at least one case."] };
    const header = rows[0].map((h) => h.trim());
    if (
      !header.some((h) => ID_COLUMNS.includes(h.toLowerCase())) ||
      !header.some((h) => h.toLowerCase() === "input")
    ) {
      return {
        items,
        errors: ['The CSV header needs an "externalId" (or "id") column and an "input" column.'],
      };
    }
    rows.slice(1).forEach((cells, index) => {
      const record = Object.fromEntries(
        header.map((h, c) => [
          h,
          h.toLowerCase() === "externalid" ||
          h.toLowerCase() === "id" ||
          h.toLowerCase() === "external_id"
            ? (cells[c] ?? "")
            : (toValue(cells[c] ?? "") ?? ""),
        ]),
      );
      const item = normaliseRecord(record, `Row ${index + 2}`, errors);
      if (item) items.push(item);
    });
    return { items, errors };
  }

  if (lower.endsWith(".jsonl") || lower.endsWith(".ndjson")) {
    text.split(/\r?\n/).forEach((line, index) => {
      if (line.trim() === "") return;
      try {
        const value: unknown = JSON.parse(line);
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
          errors.push(`Line ${index + 1}: each line must be a JSON object.`);
          return;
        }
        const item = normaliseRecord(value as Record<string, unknown>, `Line ${index + 1}`, errors);
        if (item) items.push(item);
      } catch {
        errors.push(`Line ${index + 1}: not valid JSON.`);
      }
    });
    return { items, errors };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      items,
      errors: ["The file isn't valid JSON. Use a JSON array, JSONL (one object per line) or CSV."],
    };
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { items?: unknown })?.items;
  if (!Array.isArray(list))
    return {
      items,
      errors: ['Expected a JSON array of cases (or an object with an "items" array).'],
    };
  list.forEach((value, index) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      errors.push(`Item ${index + 1}: must be an object.`);
      return;
    }
    const item = normaliseRecord(value as Record<string, unknown>, `Item ${index + 1}`, errors);
    if (item) items.push(item);
  });
  return { items, errors };
}

export type ItemsDiff = { added: number; changed: number; removed: number; total: number };

const same = (a: DatasetItem, b: DatasetItem) =>
  JSON.stringify([a.input, a.expected ?? null, a.metadata ?? {}]) ===
  JSON.stringify([b.input, b.expected ?? null, b.metadata ?? {}]);

export function diffItems(base: DatasetItem[], next: DatasetItem[]): ItemsDiff {
  const before = new Map(base.map((item) => [item.externalId, item]));
  const after = new Map(next.map((item) => [item.externalId, item]));
  let added = 0;
  let changed = 0;
  for (const [id, item] of after) {
    const old = before.get(id);
    if (!old) added += 1;
    else if (!same(old, item)) changed += 1;
  }
  const removed = [...before.keys()].filter((id) => !after.has(id)).length;
  return { added, changed, removed, total: next.length };
}

/** Next free id like "case-101", following the pattern of existing ids when there is one. */
export function nextExternalId(rows: ItemRow[]): string {
  const ids = new Set(rows.map((r) => r.externalId.trim()));
  const numbered = rows
    .map((r) => r.externalId.trim().match(/^(.*?)(\d+)$/))
    .filter(Boolean) as RegExpMatchArray[];
  const last = numbered.at(-1);
  const prefix = last ? last[1] : "case-";
  const width = last ? last[2].length : 3;
  let n = numbered.reduce((max, m) => (m[1] === prefix ? Math.max(max, Number(m[2])) : max), 0) + 1;
  while (ids.has(`${prefix}${String(n).padStart(width, "0")}`)) n += 1;
  return `${prefix}${String(n).padStart(width, "0")}`;
}
