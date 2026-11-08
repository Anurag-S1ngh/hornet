import { router } from "../init";
import { agentsRouter } from "./agents";
import { authRouter } from "./auth";
import { datasetsRouter } from "./datasets";
import { evaluatorsRouter } from "./evaluators";
import { experimentsRouter } from "./experiments";
import { healthCheck } from "./health";
import { projectsRouter } from "./projects";
import { workspacesRouter } from "./workspaces";

export const appRouter = router({
  healthCheck,
  auth: authRouter,
  workspaces: workspacesRouter,
  projects: projectsRouter,
  datasets: datasetsRouter,
  agents: agentsRouter,
  evaluators: evaluatorsRouter,
  experiments: experimentsRouter,
});

export type AppRouter = typeof appRouter;
