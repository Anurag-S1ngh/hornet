import { describe, expect, test } from "bun:test";

import { cleanConfig, configProblem, summarizeConfig } from "./evaluator-config";

describe("configProblem", () => {
  test("catches what the server would reject, in plain words", () => {
    expect(configProblem("keywords", { values: [] })).toBe("Add at least one keyword.");
    expect(configProblem("keywords", { values: ["refund"] })).toBeNull();
    expect(configProblem("custom_http", { endpoint: "" })).toBe("Enter the endpoint URL.");
    expect(configProblem("custom_http", { endpoint: "ftp://x" })).toBe(
      "The endpoint must be an http(s) URL.",
    );
    expect(
      configProblem("custom_http", { endpoint: "https://x.dev/score", authEnv: "TOKEN" }),
    ).toContain("HORNET_EVAL_SECRET_");
    expect(configProblem("llm_judge", { prompt: "  " })).toBe("Write the grading instructions.");
    expect(configProblem("json_schema", { schema: [] })).toBe("The schema must be a JSON object.");
    expect(configProblem("exact_match", {})).toBeNull();
  });
});

describe("summarizeConfig", () => {
  test("reads like a sentence instead of JSON", () => {
    expect(
      summarizeConfig("keywords", { values: ["refund", "invoice"], caseSensitive: false }),
    ).toBe("refund, invoice · any case");
    expect(summarizeConfig("contains", {})).toBe("Contains the expected value");
    expect(
      summarizeConfig("custom_http", {
        endpoint: "https://g.dev/score",
        authEnv: "HORNET_EVAL_SECRET_X",
        timeoutMs: 20000,
      }),
    ).toBe("POST https://g.dev/score · with secret · 20 s timeout");
    expect(
      summarizeConfig("json_schema", { schema: { properties: { a: {}, b: {} }, required: ["a"] } }),
    ).toBe("2 fields, 1 required");
    expect(summarizeConfig("exact_match", { trim: true })).toBe("Equals expected · trims spaces");
  });
});

describe("cleanConfig", () => {
  test("drops defaults and blanks so equal setups compare equal", () => {
    expect(cleanConfig("contains", { value: "", caseSensitive: true })).toEqual({});
    expect(cleanConfig("keywords", { values: [" refund ", ""], caseSensitive: false })).toEqual({
      values: ["refund"],
      caseSensitive: false,
    });
    expect(cleanConfig("llm_judge", { prompt: "Grade it\n", scale: "0-1", model: "" })).toEqual({
      prompt: "Grade it\n",
    });
  });
});
