"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Text that becomes editable in place: click it, type, and the change is saved when focus
 * leaves (click elsewhere, Tab, or Enter). Escape puts the old text back.
 * Renders a `<span>` so it can sit inside the existing `<h1>` / `<p>` and keep their styling.
 */
export function InlineEdit({
  value,
  onSave,
  label,
  placeholder = "",
  minLength = 0,
  maxLength,
  className = "",
}: {
  value: string;
  /** Called with the trimmed text, only when it changed. Reject to restore the old text. */
  onSave: (next: string) => Promise<unknown>;
  /** Accessible name, e.g. "Project name". */
  label: string;
  /** Shown, dimmed, while the text is empty. */
  placeholder?: string;
  minLength?: number;
  maxLength: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const cancelled = useRef(false);
  // Bumping this remounts the span, which resets its text to `value` without fighting React.
  const [version, setVersion] = useState(0);
  const restore = () => setVersion((n) => n + 1);

  async function commit() {
    const element = ref.current;
    if (!element) return;
    if (cancelled.current) {
      cancelled.current = false;
      restore();
      return;
    }

    let next = (element.textContent ?? "").replace(/\s+/g, " ").trim();
    if (next === value) {
      if (element.textContent !== value) restore();
      return;
    }
    // Cleared a required field and walked away: quietly put the original text back.
    if (next === "" && minLength > 0) {
      restore();
      return;
    }
    if (next.length < minLength) {
      toast.error(`${label} needs at least ${minLength} characters`);
      restore();
      return;
    }
    if (next.length > maxLength) {
      next = next.slice(0, maxLength);
      toast.message(`${label} shortened to ${maxLength} characters`);
    }

    try {
      await onSave(next);
    } catch {
      restore(); // the caller shows the error
    }
  }

  return (
    <span
      key={`${value}\u0000${version}`}
      ref={ref}
      role="textbox"
      aria-label={label}
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
      className={`block cursor-text outline-none focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 empty:before:text-muted-foreground/55 empty:before:content-[attr(data-placeholder)] ${className}`}
    >
      {value}
    </span>
  );
}
