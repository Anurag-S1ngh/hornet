import { publicProcedure } from "../init";

export const healthCheck = publicProcedure.query(() => {
  return "OK";
});
