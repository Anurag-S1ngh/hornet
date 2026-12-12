"use client";

import { Input } from "@hornet/ui/components/input";
import { Search } from "lucide-react";
import { useState } from "react";

/** Lists shorter than this don't get a search box; there is nothing to find. */
const MIN_ITEMS_FOR_SEARCH = 6;

/**
 * Client-side name filter for lists that are loaded in full (workspaces, projects, agents,
 * datasets, evaluators). Experiments, which grow without bound, are searched on the server.
 */
export function useListFilter<T>(items: T[], text: (item: T) => string) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? items.filter((item) => text(item).toLowerCase().includes(needle))
    : items;
  return { query, setQuery, filtered, enabled: items.length >= MIN_ITEMS_FOR_SEARCH };
}

export function ListFilter({
  label,
  query,
  onChange,
  shown,
  total,
}: {
  label: string;
  query: string;
  onChange: (value: string) => void;
  shown: number;
  total: number;
}) {
  return (
    <div className="mt-6 space-y-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label={label}
          placeholder={label}
          value={query}
          onChange={(event) => onChange(event.target.value)}
          className="pl-9"
        />
      </div>
      {query.trim() ? (
        <p className="text-xs text-muted-foreground" role="status">
          {shown === 0 ? "No matches." : `${shown} of ${total} shown`}
        </p>
      ) : null}
    </div>
  );
}
