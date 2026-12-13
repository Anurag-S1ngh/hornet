import { router } from "../init";
import { agentsRouter } from "./agents";
import { apiKeysRouter } from "./api-keys";
import { authRouter } from "./auth";
import { dashboardRouter } from "./dashboard";
import { datasetsRouter } from "./datasets";
import { evaluatorKindsRouter } from "./evaluator-kinds";
import { evaluatorsRouter } from "./evaluators";
import { experimentsRouter } from "./experiments";
import { healthCheck } from "./health";
import { membersRouter } from "./members";
import { projectsRouter } from "./projects";
import { workspacesRouter } from "./workspaces";

export const appRouter = router({
  healthCheck,
  auth: authRouter,
  dashboard: dashboardRouter,
  workspaces: workspacesRouter,
  members: membersRouter,
  projects: projectsRouter,
  datasets: datasetsRouter,
  agents: agentsRouter,
  evaluators: evaluatorsRouter,
  evaluatorKinds: evaluatorKindsRouter,
  experiments: experimentsRouter,
  apiKeys: apiKeysRouter,
});

export type AppRouter = typeof appRouter;
