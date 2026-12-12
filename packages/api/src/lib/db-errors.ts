function hasPostgresCode(error: unknown, code: string): boolean {
  let current: unknown = error;

  while (typeof current === "object" && current !== null) {
    if ((current as { code?: unknown }).code === code) {
      return true;
    }

    current = (current as { cause?: unknown }).cause;
  }

  return false;
}

export function isUniqueViolation(error: unknown): boolean {
  return hasPostgresCode(error, "23505");
}

export function isForeignKeyViolation(error: unknown): boolean {
  return hasPostgresCode(error, "23503");
}
