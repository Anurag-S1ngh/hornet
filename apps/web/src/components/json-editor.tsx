"use client";

import { Label } from "@hornet/ui/components/label";
import { Textarea } from "@hornet/ui/components/textarea";

export function parseJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

export function JsonEditor({
  id,
  label,
  value,
  onChange,
  rows = 8,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  hint?: string;
}) {
  const valid = parseJson(value).ok;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span
          aria-live="polite"
          id={`${id}-status`}
          className={`font-mono text-xs ${valid ? "text-muted-foreground" : "text-red-600 dark:text-red-400"}`}
        >
          {valid ? "valid JSON" : "invalid JSON"}
        </span>
      </div>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        spellCheck={false}
        className="font-mono text-xs"
        aria-invalid={!valid}
        aria-describedby={`${id}-status${hint ? ` ${id}-hint` : ""}`}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-xs leading-5 text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
