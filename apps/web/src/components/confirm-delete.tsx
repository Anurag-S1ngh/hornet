"use client";

import { Button } from "@hornet/ui/components/button";
import { Trash2 } from "lucide-react";
import { useState } from "react";

export function ConfirmDelete({
  name,
  onConfirm,
  pending = false,
  label,
}: {
  name: string;
  onConfirm: () => void;
  pending?: boolean;
  label?: string;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div
        className="flex items-center gap-2"
        role="group"
        aria-label={`Confirm deletion of ${name}`}
      >
        <Button
          variant="destructive"
          size="sm"
          onClick={onConfirm}
          disabled={pending}
          aria-label={`Confirm delete ${name}`}
        >
          {pending ? "Deleting…" : "Confirm"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setConfirming(false)}
          disabled={pending}
          aria-label={`Cancel deleting ${name}`}
        >
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <Button
      variant={label ? "outline" : "ghost"}
      size={label ? "sm" : "icon-sm"}
      className={
        // a labelled delete reads as destructive at rest, not as another brand-coloured action
        label
          ? "border-destructive/25 text-destructive hover:border-destructive/45 hover:bg-destructive/[0.06] aria-expanded:border-destructive/45"
          : "hover:bg-destructive/10 hover:text-destructive"
      }
      aria-label={`Delete ${name}`}
      title={`Delete ${name}`}
      onClick={() => setConfirming(true)}
    >
      <Trash2 data-icon={label ? "inline-start" : undefined} aria-hidden="true" />
      {label ?? null}
    </Button>
  );
}
