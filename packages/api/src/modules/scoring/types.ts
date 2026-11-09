export type EvaluatorContext = {
  taskId: string;
  evaluatorVersionId: string;
  input: unknown;
  expected: unknown;
  output: unknown;
  metadata: Record<string, unknown>;
  config: Record<string, unknown>;
  signal?: AbortSignal;
  fetch: typeof fetch;
};

export type EvaluatorResult =
  | {
      status: "succeeded";
      score: number;
      reason: string;
      metadata?: Record<string, unknown>;
    }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string; metadata?: Record<string, unknown> };

export type Evaluator = {
  kind: string;
  requiresExpected?: boolean;
  evaluate(ctx: EvaluatorContext): Promise<EvaluatorResult>;
};
