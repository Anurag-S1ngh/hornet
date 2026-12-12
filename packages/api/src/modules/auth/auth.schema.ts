import { z } from "zod";

const emailSchema = z.email().trim().toLowerCase();
const passwordSchema = z.string().min(8).max(128);

export const signupInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const loginInput = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const authUserOutput = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
});

export const authResultOutput = z.object({
  user: authUserOutput,
});

export const logoutOutput = z.object({
  success: z.literal(true),
});

export type SignupInput = z.infer<typeof signupInput>;
export type LoginInput = z.infer<typeof loginInput>;

export const requestPasswordResetInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

export const resetPasswordInput = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetInput>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInput>;

export const updateProfileInput = z.object({
  name: z.string().trim().min(2).max(80),
});

export const changeEmailInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  currentPassword: z.string().min(1).max(128),
});

export const changePasswordInput = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export type UpdateProfileInput = z.infer<typeof updateProfileInput>;
export type ChangeEmailInput = z.infer<typeof changeEmailInput>;
export type ChangePasswordInput = z.infer<typeof changePasswordInput>;
