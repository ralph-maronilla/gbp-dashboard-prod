import { withAuth } from "@/server/api/with-auth";
import { ok } from "@/server/api/response";
import { getAccessibleLocationIds } from "@/server/api/location-access";
import { getThemeTrend } from "@/server/data/insights";
import { env } from "@/server/env";
import { themeTrendQuerySchema } from "@/lib/schemas/insights";

/** Review Theme Trends data, limited to the caller's locations (same rules as the themes tab). */
export const GET = withAuth({ roles: ["admin", "manager", "viewer"], query: themeTrendQuerySchema }, async ({ ctx, query }) => {
  const visible = ctx.profile.role === "admin" ? null : await getAccessibleLocationIds(ctx);
  return ok(await ctx.db((tx) => getThemeTrend(tx, visible, query, env.exportTimeZone)));
});
