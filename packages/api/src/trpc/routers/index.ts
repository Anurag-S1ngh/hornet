import { router } from "../init";
import { agentsRouter } from "./agents";
import { authRouter } from "./auth";
import { datasetsRouter } from "./datasets";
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
});

export type AppRouter = typeof appRouter;
