import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { DESCRIPTIONS, keyProcedures, renderApiReference } from "./api-reference";

describe("API reference", () => {
  test("every procedure an API key can call is described", () => {
    const missing = keyProcedures()
      .map((procedure) => procedure.path)
      .filter((path) => !DESCRIPTIONS[path]);
    expect(missing).toEqual([]);
  });

  test("lists key procedures and nothing user-only", () => {
    const paths = keyProcedures().map((procedure) => procedure.path);
    expect(paths).toContain("apiKeys.whoami");
    expect(paths).toContain("experiments.compare");
    expect(paths).not.toContain("experiments.delete");
    expect(paths).not.toContain("apiKeys.create");
    expect(paths).not.toContain("workspaces.list");
  });

  test("docs/api.md is up to date (run `bun run api:docs` in packages/api)", async () => {
    const proc = Bun.spawn(["npx", "oxfmt", "--stdin-filepath", "api.md"], {
      stdin: "pipe",
      stdout: "pipe",
    });
    proc.stdin.write(renderApiReference());
    proc.stdin.end();
    const formatted = await new Response(proc.stdout).text();
    const onDisk = readFileSync(new URL("../../../docs/api.md", import.meta.url), "utf8");
    expect(onDisk).toBe(formatted);
  });
});
