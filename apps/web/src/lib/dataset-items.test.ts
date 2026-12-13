import { describe, expect, test } from "bun:test";

import {
  diffItems,
  itemToRow,
  nextExternalId,
  parseCsv,
  parseImport,
  rowToItem,
  toValue,
  validateRows,
} from "./dataset-items";

describe("dataset items", () => {
  test("cells: JSON when it parses, plain text otherwise", () => {
    expect(toValue('{"a":1}')).toEqual({ a: 1 });
    expect(toValue("billing")).toBe("billing");
    expect(toValue('"billing"')).toBe("billing");
    expect(toValue("42")).toBe(42);
    expect(toValue("   ")).toBeUndefined();
  });

  test("row round-trip keeps values", () => {
    const item = {
      externalId: "case-1",
      input: { q: "hi" },
      expected: "billing",
      metadata: { difficulty: "easy" },
    };
    expect(rowToItem(itemToRow(item))).toEqual(item);
    expect(rowToItem(itemToRow({ externalId: "c", input: "text only" }))).toEqual({
      externalId: "c",
      input: "text only",
    });
  });

  test("validation mirrors the API", () => {
    const rows = [
      { rowId: "a", externalId: "1", input: "x", expected: "", metadata: "" },
      { rowId: "b", externalId: "1", input: "y", expected: "", metadata: "" },
      { rowId: "c", externalId: "", input: "z", expected: "", metadata: "" },
      { rowId: "d", externalId: "4", input: "", expected: "y", metadata: "" },
      { rowId: "e", externalId: "5", input: "x", expected: "", metadata: "[1]" },
      { rowId: "f", externalId: "6", input: "x", expected: "", metadata: '{"k":1}' },
    ];
    const errors = validateRows(rows);
    expect(Object.keys(errors).sort()).toEqual(["b", "c", "d", "e"]);
    expect(errors.b).toContain("used twice");
  });

  test("imports JSON arrays, { items } objects and JSONL with line-level errors", () => {
    const array = parseImport(
      '[{"externalId":"a","input":"x","expected":1},{"id":2,"input":{"q":1}}]',
      "cases.json",
    );
    expect(array.errors).toEqual([]);
    expect(array.items).toEqual([
      { externalId: "a", input: "x", expected: 1 },
      { externalId: "2", input: { q: 1 } },
    ]);
    expect(parseImport('{"items":[{"externalId":"a","input":"x"}]}', "x.json").items).toHaveLength(
      1,
    );
    const jsonl = parseImport(
      '{"externalId":"a","input":"x"}\n\nnot json\n{"externalId":"c"}\n[1]',
      "cases.jsonl",
    );
    expect(jsonl.items).toHaveLength(1);
    expect(jsonl.errors).toEqual([
      "Line 3: not valid JSON.",
      'Line 4: missing an "input".',
      "Line 5: each line must be a JSON object.",
    ]);
    expect(parseImport("{oops", "x.json").errors[0]).toContain("isn't valid JSON");
  });

  test("imports CSV with quotes, embedded commas/newlines and JSON cells", () => {
    expect(parseCsv('a,b\n"x, y","line1\nline2"\n"say ""hi""",2\n')).toEqual([
      ["a", "b"],
      ["x, y", "line1\nline2"],
      ['say "hi"', "2"],
    ]);
    const csv = parseImport(
      'externalId,input,expected,metadata\ncase-1,"{""q"":""hi""}",billing,"{""tier"":1}"\ncase-2,plain question,,\n,missing id,,\n',
      "cases.csv",
    );
    expect(csv.items).toEqual([
      { externalId: "case-1", input: { q: "hi" }, expected: "billing", metadata: { tier: 1 } },
      { externalId: "case-2", input: "plain question" },
    ]);
    expect(csv.errors).toEqual(['Row 4: missing an "externalId" (or "id").']);
    expect(parseImport("question,answer\nx,y\n", "bad.csv").errors[0]).toContain("header needs");
  });

  test("diff counts added, changed and removed cases", () => {
    const base = [
      { externalId: "1", input: "a" },
      { externalId: "2", input: "b", expected: "x" },
      { externalId: "3", input: "c" },
    ];
    const next = [
      { externalId: "1", input: "a" },
      { externalId: "2", input: "b", expected: "y" },
      { externalId: "4", input: "d" },
      { externalId: "5", input: "e" },
    ];
    expect(diffItems(base, next)).toEqual({ added: 2, changed: 1, removed: 1, total: 4 });
  });

  test("suggests the next id following the existing pattern", () => {
    const rows = ["case-001", "case-002", "case-010"].map((externalId) => ({
      rowId: externalId,
      externalId,
      input: "x",
      expected: "",
      metadata: "",
    }));
    expect(nextExternalId(rows)).toBe("case-011");
    expect(nextExternalId([])).toBe("case-001");
  });
});
