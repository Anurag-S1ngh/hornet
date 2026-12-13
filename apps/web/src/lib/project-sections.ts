import { Bot, Database, FlaskConical, GitCompareArrows, KeyRound, ListChecks } from "lucide-react";

/** A project's sections, shared by the sidebar (desktop) and the tab strip (small screens). */
export function projectSections(projectId: string) {
  return [
    { href: `/p/${projectId}`, label: "Datasets", exact: true, icon: Database },
    { href: `/p/${projectId}/agents`, label: "Agents", exact: false, icon: Bot },
    { href: `/p/${projectId}/evaluators`, label: "Evaluators", exact: false, icon: ListChecks },
    { href: `/p/${projectId}/experiments`, label: "Experiments", exact: false, icon: FlaskConical },
    { href: `/p/${projectId}/compare`, label: "Compare", exact: false, icon: GitCompareArrows },
    { href: `/p/${projectId}/api-keys`, label: "API keys", exact: false, icon: KeyRound },
  ];
}

export function isSectionActive(
  section: { href: string; exact: boolean },
  pathname: string,
): boolean {
  return section.exact ? pathname === section.href : pathname.startsWith(section.href);
}
