"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { Pencil } from "lucide-react";
import { useState } from "react";

export type DetailsValue = { name: string; description?: string | null };

export function EditButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Edit ${name}`}
      title={`Edit ${name}`}
      onClick={onClick}
    >
      <Pencil aria-hidden="true" />
    </Button>
  );
}

/**
 * Inline form for renaming a resource and, when `withDescription` is set, editing its
 * description. Only changed fields are passed to `onSave`; an empty description clears it.
 */
export function EditDetailsForm({
  id,
  initial,
  withDescription = true,
  pending = false,
  onSave,
  onCancel,
}: {
  id: string;
  initial: DetailsValue;
  withDescription?: boolean;
  pending?: boolean;
  onSave: (changes: Partial<DetailsValue>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? "");

  const changes: Partial<DetailsValue> = {};
  if (name.trim() !== initial.name) changes.name = name.trim();
  if (withDescription && description.trim() !== (initial.description ?? "")) {
    changes.description = description.trim() || null;
  }
  const dirty = Object.keys(changes).length > 0;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dirty) onSave(changes);
    else onCancel();
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending) onCancel();
      }}
      className="grid w-full gap-4 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
      aria-label={`Edit ${initial.name}`}
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          maxLength={80}
          required
          autoFocus
        />
      </div>
      {withDescription ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Input
            id={`${id}-description`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional"
            maxLength={500}
          />
        </div>
      ) : (
        <div className="hidden lg:block" />
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending || name.trim().length < 2}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
