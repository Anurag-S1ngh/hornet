import { z } from "zod";
import {
  getProfile,
  getSession,
  login,
  logout,
  logoutAll,
  refresh,
  signup,
} from "../../modules/auth/auth.service";
import { requestPasswordReset, resetPassword } from "../../modules/auth/password-reset.service";
import { changeEmail, changePassword, updateProfile } from "../../modules/auth/account.service";
import {
  authResultOutput,
  authUserOutput,
  loginInput,
  logoutOutput,
  requestPasswordResetInput,
  updateProfileInput,
  changeEmailInput,
  changePasswordInput,
  resetPasswordInput,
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
  requestPasswordReset: publicProcedure
    .input(requestPasswordResetInput)
    .output(logoutOutput)
    .mutation(({ ctx, input }) => requestPasswordReset(ctx, input)),
  resetPassword: publicProcedure
    .input(resetPasswordInput)
    .output(logoutOutput)
    .mutation(({ ctx, input }) => resetPassword(ctx, input)),
  updateProfile: protectedProcedure
    .input(updateProfileInput)
    .output(authUserOutput)
    .mutation(({ ctx, input }) => updateProfile(ctx, ctx.user.id, input)),
  changeEmail: protectedProcedure
    .input(changeEmailInput)
    .output(authUserOutput)
    .mutation(({ ctx, input }) => changeEmail(ctx, ctx.user.id, input)),
  changePassword: protectedProcedure
    .input(changePasswordInput)
    .output(z.object({ otherSessionsSignedOut: z.number().int() }))
    .mutation(({ ctx, input }) => changePassword(ctx, ctx.user.id, input)),
  me: protectedProcedure.output(authUserOutput).query(({ ctx }) => getProfile(ctx, ctx.user.id)),
});
