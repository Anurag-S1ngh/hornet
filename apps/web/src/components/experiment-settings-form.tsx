"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useState } from "react";

export type ExperimentSettings = {
  name: string;
  concurrencyLimit: number;
  timeoutMs: number;
  maxRetries: number;
};

const LIMITS = {
  concurrencyLimit: { min: 1, max: 1000 },
  timeoutMs: { min: 1, max: 600_000 },
  maxRetries: { min: 0, max: 10 },
} as const;

function inRange(value: number, key: keyof typeof LIMITS) {
  return Number.isInteger(value) && value >= LIMITS[key].min && value <= LIMITS[key].max;
}

/**
 * Edits an experiment's name and, while it is still a draft, its run settings. Once a run starts
 * the API rejects run-setting changes, so the numeric fields are hidden rather than disabled.
 */
export function ExperimentSettingsForm({
  initial,
  isDraft,
  pending = false,
  onSave,
  onCancel,
}: {
  initial: ExperimentSettings;
  isDraft: boolean;
  pending?: boolean;
  onSave: (changes: Partial<ExperimentSettings>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [concurrency, setConcurrency] = useState(String(initial.concurrencyLimit));
  const [timeout, setTimeoutMs] = useState(String(initial.timeoutMs));
  const [retries, setRetries] = useState(String(initial.maxRetries));

  const numbers = {
    concurrencyLimit: Number(concurrency),
    timeoutMs: Number(timeout),
    maxRetries: Number(retries),
  };
  const numbersValid =
    !isDraft ||
    (inRange(numbers.concurrencyLimit, "concurrencyLimit") &&
      inRange(numbers.timeoutMs, "timeoutMs") &&
      inRange(numbers.maxRetries, "maxRetries"));
  const valid = name.trim().length >= 2 && numbersValid;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;

    const changes: Partial<ExperimentSettings> = {};
    if (name.trim() !== initial.name) changes.name = name.trim();
    if (isDraft) {
      for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
        if (numbers[key] !== initial[key]) changes[key] = numbers[key];
      }
    }

    if (Object.keys(changes).length > 0) onSave(changes);
    else onCancel();
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending) onCancel();
      }}
      className="form-panel space-y-5 p-5 sm:p-6"
      aria-label="Edit experiment"
    >
      <div className="space-y-2">
        <Label htmlFor="experiment-edit-name">Name</Label>
        <Input
          id="experiment-edit-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          maxLength={80}
          required
          autoFocus
        />
      </div>

      {isDraft ? (
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="experiment-edit-concurrency">Concurrency</Label>
            <Input
              id="experiment-edit-concurrency"
              type="number"
              inputMode="numeric"
              min={LIMITS.concurrencyLimit.min}
              max={LIMITS.concurrencyLimit.max}
              value={concurrency}
              onChange={(event) => setConcurrency(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="experiment-edit-timeout">Timeout (ms)</Label>
            <Input
              id="experiment-edit-timeout"
              type="number"
              inputMode="numeric"
              min={LIMITS.timeoutMs.min}
              max={LIMITS.timeoutMs.max}
              value={timeout}
              onChange={(event) => setTimeoutMs(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="experiment-edit-retries">Max retries</Label>
            <Input
              id="experiment-edit-retries"
              type="number"
              inputMode="numeric"
              min={LIMITS.maxRetries.min}
              max={LIMITS.maxRetries.max}
              value={retries}
              onChange={(event) => setRetries(event.target.value)}
              required
            />
          </div>
        </div>
      ) : (
        <p className="text-xs leading-5 text-muted-foreground">
          Run settings and evaluators are locked once an experiment starts, so its results stay
          reproducible. Only the name can change.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !valid}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
