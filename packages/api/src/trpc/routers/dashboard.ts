import { dashboardOverviewOutput } from "../../modules/dashboard/dashboard.schema";
import { getDashboardOverview } from "../../modules/dashboard/dashboard.service";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const dashboardRouter = router({
  overview: protectedProcedure
    .output(dashboardOverviewOutput)
    .query(({ ctx }) => getDashboardOverview(ctx, ctx.user.id)),
});
