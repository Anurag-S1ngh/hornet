export type ScoreVerdict = "improved" | "regressed" | "unchanged";
export type ExperimentVerdict = "improved" | "regressed" | "inconclusive";

export function classifyScore(input: {
  baselinePassed: boolean | null;
  candidatePassed: boolean | null;
  baselineScore: number | null;
  candidateScore: number | null;
  minScoreDelta: number;
}): ScoreVerdict {
  if (input.baselinePassed === false && input.candidatePassed === true) {
    return "improved";
  }
  if (input.baselinePassed === true && input.candidatePassed === false) {
    return "regressed";
  }
  if (input.baselineScore === null || input.candidateScore === null) {
    return "unchanged";
  }

  const delta = input.candidateScore - input.baselineScore;
  if (delta >= input.minScoreDelta) {
    return "improved";
  }
  if (delta <= -input.minScoreDelta) {
    return "regressed";
  }
  return "unchanged";
}

export function aggregateTaskVerdicts(verdicts: ScoreVerdict[]): ScoreVerdict {
  if (verdicts.includes("regressed")) {
    return "regressed";
  }
  if (verdicts.includes("improved")) {
    return "improved";
  }
  return "unchanged";
}

export function experimentVerdict(input: {
  compared: number;
  minSampleSize: number;
  passRateDelta: number;
  evaluatorMeanDeltas: number[];
  minScoreDelta: number;
}): ExperimentVerdict {
  if (input.compared < input.minSampleSize) {
    return "inconclusive";
  }

  const anyEvaluatorRegression = input.evaluatorMeanDeltas.some(
    (delta) => delta <= -input.minScoreDelta,
  );

  if (input.passRateDelta <= -input.minScoreDelta || anyEvaluatorRegression) {
    return "regressed";
  }

  if (input.passRateDelta >= input.minScoreDelta && !anyEvaluatorRegression) {
    return "improved";
  }

  return "inconclusive";
}

export function quantile(sorted: number[], q: number) {
  if (sorted.length === 0) {
    return null;
  }
  if (sorted.length === 1) {
    return sorted[0] ?? null;
  }
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const rest = position - lower;
  const a = sorted[lower] ?? 0;
  const b = sorted[Math.min(lower + 1, sorted.length - 1)] ?? a;
  return a + (b - a) * rest;
}

export function durationStats(values: number[]) {
  const clean = values.filter((value) => Number.isFinite(value));
  if (clean.length === 0) {
    return null;
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const mean = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  return {
    mean,
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
  };
}

export function sumIfComplete(values: (number | null)[]) {
  if (values.length === 0 || values.some((value) => value === null)) {
    return null;
  }
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}
