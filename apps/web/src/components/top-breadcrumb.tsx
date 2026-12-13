"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";

import { breadcrumbTrail, crumbIds } from "@/lib/breadcrumbs";
import { useTRPC } from "@/utils/trpc";

/** Where you are, in the sticky top bar. Names come from the same queries the pages use, so they're cached. */
export function TopBreadcrumb() {
  const trpc = useTRPC();
  const pathname = usePathname();
  const ids = crumbIds(pathname);

  const workspace = useQuery(
    trpc.workspaces.get.queryOptions(
      { id: ids.workspaceId ?? "" },
      { enabled: Boolean(ids.workspaceId) },
    ),
  );
  const project = useQuery(
    trpc.projects.get.queryOptions(
      { id: ids.projectId ?? "" },
      { enabled: Boolean(ids.projectId) },
    ),
  );
  const experiment = useQuery(
    trpc.experiments.get.queryOptions(
      { id: ids.experimentId ?? "" },
      { enabled: Boolean(ids.experimentId) },
    ),
  );

  const crumbs = breadcrumbTrail(pathname, {
    workspace: workspace.data?.name,
    project: project.data?.name,
    experiment: experiment.data?.name,
  });

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <Fragment key={`${index}-${crumb.label}`}>
              {index > 0 ? (
                <li
                  aria-hidden="true"
                  className={`shrink-0 text-muted-foreground/60 ${last ? "" : "hidden sm:block"}`}
                >
                  <ChevronRight className="size-3.5" />
                </li>
              ) : null}
              {/* phones show the first crumb (the project) and the current page, not the middle */}
              <li
                className={`min-w-0 ${
                  last
                    ? "shrink"
                    : index === 0
                      ? "max-w-[8.5rem] shrink-[2] sm:max-w-none"
                      : "hidden shrink-[2] sm:block"
                }`}
              >
                {crumb.href && !last ? (
                  <Link
                    href={crumb.href as Route}
                    title={crumb.label}
                    className="block max-w-[16rem] truncate rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current={last ? "page" : undefined}
                    title={crumb.label}
                    className={`block truncate ${last ? "font-medium text-foreground" : "text-muted-foreground"}`}
                  >
                    {crumb.label}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
