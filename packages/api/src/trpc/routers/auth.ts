import {
  getProfile,
  getSession,
  login,
  logout,
  logoutAll,
  refresh,
  signup,
} from "../../modules/auth/auth.service";
import {
  authResultOutput,
  authUserOutput,
  loginInput,
  logoutOutput,
  signupInput,
} from "../../modules/auth/auth.schema";
import { publicProcedure, router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const authRouter = router({
  signup: publicProcedure
    .input(signupInput)
    .output(authResultOutput)
    .mutation(({ ctx, input }) => signup(ctx, input)),
  login: publicProcedure
    .input(loginInput)
    .output(authResultOutput)
    .mutation(({ ctx, input }) => login(ctx, input)),
  refresh: publicProcedure.output(authResultOutput).mutation(({ ctx }) => refresh(ctx)),
  logout: publicProcedure.output(logoutOutput).mutation(({ ctx }) => logout(ctx)),
  logoutAll: protectedProcedure
    .output(logoutOutput)
    .mutation(({ ctx }) => logoutAll(ctx, ctx.user.id)),
  session: publicProcedure.output(authUserOutput.nullable()).query(({ ctx }) => getSession(ctx)),
  me: protectedProcedure.output(authUserOutput).query(({ ctx }) => getProfile(ctx, ctx.user.id)),
});
