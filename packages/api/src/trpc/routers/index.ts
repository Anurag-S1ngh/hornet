import { router } from "../init";
import { authRouter } from "./auth";
import { healthCheck } from "./health";
import { projectsRouter } from "./projects";
import { workspacesRouter } from "./workspaces";

export const appRouter = router({
  healthCheck,
  auth: authRouter,
  workspaces: workspacesRouter,
  projects: projectsRouter,
});

export type AppRouter = typeof appRouter;
