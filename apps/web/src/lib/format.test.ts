import { describe, expect, test } from "bun:test";

import { formatDuration, formatRelative } from "./format";

describe("format", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  test("relative times read naturally and fall back to a date", () => {
    expect(formatRelative("2026-12-13T11:59:30Z", now)).toBe("just now");
    expect(formatRelative("2026-12-13T11:55:00Z", now)).toBe("5 min ago");
    expect(formatRelative("2026-12-13T09:00:00Z", now)).toBe("3 h ago");
    expect(formatRelative("2026-12-12T12:00:00Z", now)).toBe("1 day ago");
    expect(formatRelative("2026-10-01T12:00:00Z", now)).toBe("1 Oct 2026");
  });

  test("durations", () => {
    expect(formatDuration(8_000)).toBe("8 s");
    expect(formatDuration(125_000)).toBe("2 min 5 s");
    expect(formatDuration(3_840_000)).toBe("1 h 4 min");
  });
});
