/**
 * Returns `value` only if it is a path on this site, so a crafted ?next= link can't send people
 * to another origin after signing in ("//evil.com" and "/\evil.com" are protocol-relative).
 */
export function safeNext(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  if (value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}

export function withNext(path: string, next: string | null) {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}
