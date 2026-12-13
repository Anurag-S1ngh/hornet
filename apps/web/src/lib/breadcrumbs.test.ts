import { describe, expect, test } from "bun:test";

import { breadcrumbTrail, crumbIds } from "./breadcrumbs";

const P = "/p/277127f5-f586-4b4a-93f3-dd3e440fc200";
const names = { project: "Northwind", experiment: "Nightly run", workspace: "Acme" };

describe("breadcrumbTrail", () => {
  test("project sections start with the project, linked to its home", () => {
    expect(breadcrumbTrail(`${P}/experiments`, names)).toEqual([
      { label: "Northwind", href: P },
      { label: "Experiments" },
    ]);
    expect(breadcrumbTrail(P, names)).toEqual([
      { label: "Northwind", href: P },
      { label: "Datasets" },
    ]);
    expect(breadcrumbTrail(`${P}/api-keys`, names).at(-1)).toEqual({ label: "API keys" });
  });

  test("an experiment links back to the list and ends with its name", () => {
    expect(breadcrumbTrail(`${P}/experiments/abc`, names)).toEqual([
      { label: "Northwind", href: P },
      { label: "Experiments", href: `${P}/experiments` },
      { label: "Nightly run" },
    ]);
  });

  test("unloaded names hold their place; other pages get one crumb", () => {
    expect(breadcrumbTrail(`${P}/agents`, {})[0]?.label).toBe("…");
    expect(breadcrumbTrail("/w/123", names)).toEqual([{ label: "Acme" }]);
    expect(breadcrumbTrail("/settings", {})).toEqual([{ label: "Account settings" }]);
    expect(breadcrumbTrail("/dashboard", {})).toEqual([{ label: "Overview" }]);
  });
});

describe("crumbIds", () => {
  test("reads the ids the trail needs names for", () => {
    expect(crumbIds(`${P}/experiments/abc`)).toEqual({
      projectId: "277127f5-f586-4b4a-93f3-dd3e440fc200",
      experimentId: "abc",
    });
    expect(crumbIds(`${P}/compare`)).toEqual({ projectId: "277127f5-f586-4b4a-93f3-dd3e440fc200" });
    expect(crumbIds("/w/9")).toEqual({ workspaceId: "9" });
    expect(crumbIds("/dashboard")).toEqual({});
  });
});
