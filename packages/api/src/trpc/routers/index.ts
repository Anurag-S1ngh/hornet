import { router } from "../init";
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
});

export type AppRouter = typeof appRouter;
