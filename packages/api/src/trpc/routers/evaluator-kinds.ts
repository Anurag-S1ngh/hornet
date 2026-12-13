import { evaluatorKindListOutput } from "../../modules/evaluators/evaluators.schema";
import { listEvaluatorKinds } from "../../modules/scoring/kinds.service";
import { router } from "../init";
import { projectProcedure } from "../middleware/auth";

export const evaluatorKindsRouter = router({
  // global and read-only; API keys need it to pick a kind
  list: projectProcedure
    .output(evaluatorKindListOutput)
    .query(({ ctx }) => listEvaluatorKinds(ctx)),
});
