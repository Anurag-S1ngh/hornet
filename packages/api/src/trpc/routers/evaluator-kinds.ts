import { evaluatorKindListOutput } from "../../modules/evaluators/evaluators.schema";
import { listEvaluatorKinds } from "../../modules/scoring/kinds.service";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const evaluatorKindsRouter = router({
  list: protectedProcedure
    .output(evaluatorKindListOutput)
    .query(({ ctx }) => listEvaluatorKinds(ctx)),
});
