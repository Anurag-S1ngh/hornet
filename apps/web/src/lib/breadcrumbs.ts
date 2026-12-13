/** The top bar's trail for a path, e.g. Northwind billing support > Experiments > Nightly run. */

export type Crumb = { label: string; href?: string };

export type CrumbIds = { workspaceId?: string; projectId?: string; experimentId?: string };

const SECTIONS: Record<string, string> = {
  agents: "Agents",
  evaluators: "Evaluators",
  experiments: "Experiments",
  compare: "Compare",
  "api-keys": "API keys",
};

/** Which records the trail needs names for. */
export function crumbIds(pathname: string): CrumbIds {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "w" && parts[1]) return { workspaceId: parts[1] };
  if (parts[0] === "p" && parts[1]) {
    return {
      projectId: parts[1],
      ...(parts[2] === "experiments" && parts[3] ? { experimentId: parts[3] } : {}),
    };
  }
  return {};
}

/** Names that haven't loaded yet show as "…" so the bar doesn't jump. The last crumb is the current page. */
export function breadcrumbTrail(
  pathname: string,
  names: { workspace?: string; project?: string; experiment?: string },
): Crumb[] {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "settings") return [{ label: "Account settings" }];
  if (parts[0] === "w" && parts[1]) return [{ label: names.workspace ?? "…" }];
  if (parts[0] === "p" && parts[1]) {
    const base = `/p/${parts[1]}`;
    const project = { label: names.project ?? "…", href: base };
    const section = parts[2] ? SECTIONS[parts[2]] : undefined;
    if (!section) return [project, { label: "Datasets" }];
    if (parts[2] === "experiments" && parts[3]) {
      return [
        project,
        { label: section, href: `${base}/experiments` },
        { label: names.experiment ?? "…" },
      ];
    }
    return [project, { label: section }];
  }
  return [{ label: "Overview" }];
}
