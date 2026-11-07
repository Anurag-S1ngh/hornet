import { router } from "../init";
import { authRouter } from "./auth";
import { healthCheck } from "./health";

export const appRouter = router({
  healthCheck,
  auth: authRouter,
});

export type AppRouter = typeof appRouter;
