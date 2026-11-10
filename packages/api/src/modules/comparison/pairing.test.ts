import { describe, expect, test } from "bun:test";

import {
  aggregateTaskVerdicts,
  classifyScore,
  durationStats,
  experimentVerdict,
  sumIfComplete,
} from "./pairing";

const base = {
  baselinePassed: true,
  candidatePassed: true,
  baselineScore: 0.8,
  candidateScore: 0.8,
  minScoreDelta: 0.05,
};

describe("classifyScore", () => {
  test("pass flip dominates score", () => {
    expect(classifyScore({ ...base, baselinePassed: false, candidatePassed: true })).toBe(
      "improved",
    );
    expect(classifyScore({ ...base, baselinePassed: true, candidatePassed: false })).toBe(
      "regressed",
    );
  });

  test("score delta applies when pass state is unchanged", () => {
    expect(classifyScore({ ...base, candidateScore: 0.9 })).toBe("improved");
    expect(classifyScore({ ...base, candidateScore: 0.7 })).toBe("regressed");
    expect(classifyScore({ ...base, candidateScore: 0.83 })).toBe("unchanged");
  });

  test("missing scores never classify from delta", () => {
    expect(classifyScore({ ...base, baselineScore: null, candidateScore: 0.99 })).toBe("unchanged");
  });
});

describe("aggregateTaskVerdicts", () => {
  test("regression dominates", () => {
    expect(aggregateTaskVerdicts(["improved", "regressed"])).toBe("regressed");
    expect(aggregateTaskVerdicts(["improved", "unchanged"])).toBe("improved");
    expect(aggregateTaskVerdicts(["unchanged"])).toBe("unchanged");
  });
});

describe("experimentVerdict", () => {
  const verdict = (input: Partial<Parameters<typeof experimentVerdict>[0]>) =>
    experimentVerdict({
      compared: 100,
      minSampleSize: 20,
      passRateDelta: 0,
      evaluatorMeanDeltas: [0],
      minScoreDelta: 0.05,
      ...input,
    });

  test("small samples are inconclusive", () => {
    expect(verdict({ compared: 5, passRateDelta: 0.5 })).toBe("inconclusive");
  });

  test("any evaluator regression forces regressed", () => {
    expect(verdict({ passRateDelta: 0.2, evaluatorMeanDeltas: [0.1, -0.2] })).toBe("regressed");
  });

  test("improvement requires no evaluator regression", () => {
    expect(verdict({ passRateDelta: 0.2, evaluatorMeanDeltas: [0.1, 0.05] })).toBe("improved");
    expect(verdict({ passRateDelta: 0.01, evaluatorMeanDeltas: [0.1] })).toBe("inconclusive");
  });
});

describe("helpers", () => {
  test("duration stats return mean and percentiles", () => {
    expect(durationStats([100, 200, 300])).toEqual({ mean: 200, p50: 200, p95: 290 });
    expect(durationStats([])).toBeNull();
  });

  test("cost sums only when complete", () => {
    expect(sumIfComplete([1, 2])).toBe(3);
    expect(sumIfComplete([1, null])).toBeNull();
    expect(sumIfComplete([])).toBeNull();
  });
});
