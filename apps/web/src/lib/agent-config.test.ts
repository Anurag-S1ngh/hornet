import { describe, expect, test } from "bun:test";

import {
  configToForm,
  describeChanges,
  emptyForm,
  formToConfig,
  hasErrors,
  isPrivateEndpoint,
  maskConfig,
  validateForm,
} from "./agent-config";

describe("agent config form", () => {
  test("round-trips a config through the form, keeping value types", () => {
    const config = {
      endpoint: "https://agents.example.com/run",
      headers: { Authorization: "Bearer secret", "X-Team": "evals" },
      model: "glm-5.3-flash",
      temperature: 0.2,
      stream: false,
      tools: ["read_policy", "calculate"],
      notes: "fixes rounding",
    };
    const form = configToForm(config);
    expect(form.endpoint).toBe(config.endpoint);
    expect(form.headers.map((h) => h.name)).toEqual(["Authorization", "X-Team"]);
    expect(form.details.map((d) => [d.key, d.kind])).toEqual([
      ["model", "text"],
      ["temperature", "number"],
      ["stream", "boolean"],
      ["tools", "json"],
    ]);
    expect(form.notes).toBe("fixes rounding");
    expect(formToConfig(form)).toEqual(config);
  });

  test("drops empty rows and omits empty headers and notes", () => {
    const form = { ...emptyForm(), endpoint: " https://a.io/run " };
    form.headers.push({ id: "h", name: "", value: "" });
    form.details.push({ id: "d", key: "", value: "", kind: "text" });
    expect(hasErrors(validateForm(form))).toBe(false);
    expect(formToConfig(form)).toEqual({ endpoint: "https://a.io/run" });
  });

  test("explains what is wrong with the endpoint", () => {
    const check = (endpoint: string) => validateForm({ ...emptyForm(), endpoint }).endpoint;
    expect(check("")).toContain("Enter the URL");
    expect(check("agents.example.com")).toContain("http://");
    expect(check("ftp://a.io")).toContain("http://");
    expect(check("https://user:pw@a.io/run")).toContain("Authorization header");
    expect(check("http://localhost:4330/resolve")).toBeUndefined();
  });

  test("rejects bad, reserved and duplicate headers and invalid details", () => {
    const form = {
      ...emptyForm(),
      endpoint: "https://a.io",
      headers: [
        { id: "1", name: "Bad Name", value: "x" },
        { id: "2", name: "Idempotency-Key", value: "x" },
        { id: "3", name: "X-Team", value: "a" },
        { id: "4", name: "x-team", value: "b" },
        { id: "5", name: "", value: "orphan" },
      ],
      details: [
        { id: "a", key: "endpoint", value: "x", kind: "text" as const },
        { id: "b", key: "temperature", value: "warm", kind: "number" as const },
        { id: "c", key: "tools", value: "[oops", kind: "json" as const },
        { id: "d", key: "model", value: "m", kind: "text" as const },
        { id: "e", key: "model", value: "n", kind: "text" as const },
      ],
    };
    const errors = validateForm(form);
    expect(Object.keys(errors.headers).sort()).toEqual(["1", "2", "4", "5"]);
    expect(errors.headers["2"]).toContain("set by Hornet");
    expect(Object.keys(errors.details).sort()).toEqual(["a", "b", "c", "e"]);
  });

  test("detects private endpoints", () => {
    for (const url of [
      "http://localhost:4330",
      "http://127.0.0.1",
      "http://10.1.2.3",
      "http://192.168.1.9",
      "http://172.20.0.1",
      "http://[::1]:8080",
      "http://printer.local",
    ]) {
      expect(isPrivateEndpoint(url)).toBe(true);
    }
    for (const url of [
      "https://agents.example.com",
      "http://172.32.0.1",
      "http://8.8.8.8",
      "not a url",
    ]) {
      expect(isPrivateEndpoint(url)).toBe(false);
    }
  });

  test("describes changes without revealing header values", () => {
    const base = {
      endpoint: "http://a/run",
      headers: { Authorization: "Bearer old", "X-Old": "1" },
      reasoning_effort: "low",
      model: "glm",
    };
    const next = {
      endpoint: "http://b/run",
      headers: { Authorization: "Bearer new", "X-Team": "evals" },
      reasoning_effort: "high",
      provider: "go",
    };
    const changes = describeChanges(base, next);
    expect(changes).toEqual([
      "endpoint → http://b/run",
      "header value changed: Authorization",
      "header added: X-Team",
      "header removed: X-Old",
      "reasoning_effort: low → high",
      "model removed",
      "provider: go",
    ]);
    expect(changes.join(" ")).not.toContain("Bearer");
    expect(describeChanges(null, next)).toEqual(["First version"]);
  });

  test("masks header values for display", () => {
    expect(maskConfig({ endpoint: "x", headers: { Authorization: "Bearer s" } })).toEqual({
      endpoint: "x",
      headers: { Authorization: "••••••" },
    });
    expect(maskConfig({ endpoint: "x" })).toEqual({ endpoint: "x" });
  });
});
