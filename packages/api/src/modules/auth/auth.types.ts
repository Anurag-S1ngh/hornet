import type { z } from "zod";

import type { authUserOutput } from "./auth.schema";

export type AuthUser = z.infer<typeof authUserOutput>;

export type AuthResult = {
  user: AuthUser;
};
