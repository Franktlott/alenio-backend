import { Hono } from "hono";
import { auth } from "../auth";
import { prisma } from "../prisma";
import { authGuard } from "../middleware/auth-guard";
import { createPendingWorkspaceCheckout, reconcilePendingWorkspaceCheckout } from "../lib/pending-workspace-checkout";

type Variables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
};

const workspaceCheckoutsRouter = new Hono<{ Variables: Variables }>();
workspaceCheckoutsRouter.use("*", authGuard);

workspaceCheckoutsRouter.post("/", async (c) => {
  const user = c.get("user")!;
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    industry?: string;
    location?: string;
    plan?: string;
    playToken?: string;
  };
  const result = await createPendingWorkspaceCheckout({
    userId: user.id,
    userEmail: user.email,
    name: body.name ?? "",
    industry: body.industry,
    location: body.location,
    plan: body.plan === "operations" ? "operations" : "pro",
    playToken: typeof body.playToken === "string" ? body.playToken : null,
  });
  if (!result.ok) {
    return c.json({ error: { code: result.code, message: result.message } }, result.status);
  }
  return c.json(
    {
      data: {
        checkoutId: result.checkoutId,
        url: result.url,
        expiresAt: result.expiresAt,
      },
    },
    201,
  );
});

workspaceCheckoutsRouter.get("/:checkoutId", async (c) => {
  const user = c.get("user")!;
  const checkoutId = c.req.param("checkoutId");
  c.header("Cache-Control", "no-store");
  const loadCheckout = () => prisma.pendingWorkspaceCheckout.findFirst({
    where: { id: checkoutId, userId: user.id },
    include: {
      team: {
        select: {
          id: true,
          name: true,
          industry: true,
          location: true,
          image: true,
          timezone: true,
          inviteCode: true,
          createdAt: true,
          _count: {
            select: {
              members: true,
              tasks: { where: { kind: "workspace_task" } },
            },
          },
        },
      },
    },
  });
  let checkout = await loadCheckout();
  if (!checkout) {
    return c.json({ error: { code: "NOT_FOUND", message: "Workspace checkout not found." } }, 404);
  }

  if (["pending", "awaiting_payment", "expired"].includes(checkout.status) && checkout.stripeCheckoutSessionId) {
    try {
      await reconcilePendingWorkspaceCheckout({
        id: checkout.id,
        userId: user.id,
        stripeCheckoutSessionId: checkout.stripeCheckoutSessionId,
      });
    } catch (error) {
      console.error("[workspace-checkout] Status verification failed", checkoutId, error);
      const current = await loadCheckout();
      if (current?.status !== "completed") {
        return c.json({ error: { code: "CHECKOUT_STATUS_UNAVAILABLE", message: "Could not verify your payment right now. Check workspace status again before starting another checkout." } }, 502);
      }
    }
    checkout = await loadCheckout() ?? checkout;
  } else if (checkout.status === "pending" && checkout.expiresAt.getTime() <= Date.now()) {
    await prisma.pendingWorkspaceCheckout.updateMany({
      where: { id: checkout.id, status: "pending", stripeCheckoutSessionId: null },
      data: { status: "expired", nameKey: null },
    });
    checkout = await loadCheckout() ?? checkout;
  }
  return c.json({
    data: {
      checkoutId: checkout.id,
      status: ["processing", "awaiting_payment"].includes(checkout.status) ? "pending" : checkout.status,
      teamId: checkout.teamId,
      team: checkout.team ? { ...checkout.team, role: "owner" as const } : null,
    },
  });
});

export { workspaceCheckoutsRouter };
