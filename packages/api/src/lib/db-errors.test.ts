import { describe, expect, test } from "bun:test";

import { isForeignKeyViolation, isUniqueViolation } from "./db-errors";

describe("database error classification", () => {
  test("finds PostgreSQL error codes through nested causes", () => {
    const error = new Error("query failed", { cause: { code: "23503" } });

    expect(isForeignKeyViolation(error)).toBe(true);
    expect(isUniqueViolation(error)).toBe(false);
  });

  test("does not classify unrelated errors", () => {
    expect(isForeignKeyViolation(new Error("network unavailable"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
