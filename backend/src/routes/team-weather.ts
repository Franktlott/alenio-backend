import { Hono } from "hono";
import { auth } from "../auth";
import { prisma } from "../prisma";
import { getWorkspaceWeather } from "../lib/workspace-weather";
import { authGuard } from "../middleware/auth-guard";

type Variables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
};

/** GET /api/teams/:teamId/weather — any workspace member. Always 200 with a status. */
const teamWeatherRouter = new Hono<{ Variables: Variables }>();
teamWeatherRouter.use("*", authGuard);

teamWeatherRouter.get("/", async (c) => {
  const user = c.get("user")!;
  const teamId = c.req.param("teamId") as string;
  const membership = await prisma.teamMember.findUnique({
    where: { userId_teamId: { userId: user.id, teamId } },
    select: { team: { select: { location: true } } },
  });
  if (!membership) {
    return c.json({ error: { message: "Not a member of this workspace", code: "FORBIDDEN" } }, 403);
  }
  c.header("Cache-Control", "private, max-age=300");
  return c.json({ data: await getWorkspaceWeather(membership.team.location) });
});

export { teamWeatherRouter };
