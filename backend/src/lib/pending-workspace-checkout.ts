import type Stripe from "stripe";
import { prisma } from "../prisma";
import { createPendingWorkspaceCheckoutSession } from "./team-billing-sessions";
import { isTeamNameTakenForUser, normalizeTeamName, pendingWorkspaceNameKey } from "./team-name";
import { normalizeWorkspaceLocation } from "./workspace-location";
import { getWorkspaceTrialEligibility } from "./workspace-trial-policy";
import { resolveTimeZone } from "./timezone";
import { getStripeClient, stripeCustomerIdOfSubscription } from "./stripe-billing";

// Stripe requires expires_at to remain at least 30 minutes in the future when received.
const CHECKOUT_TTL_MS = 31 * 60 * 1000;

type CheckoutError = {
  ok: false;
  status: 400 | 403 | 409 | 500 | 502 | 503;
  code: string;
  message: string;
};

export type CreatePendingWorkspaceCheckoutResult =
  | {
      ok: true;
      checkoutId: string;
      url: string;
      expiresAt: Date;
    }
  | CheckoutError;

function currentPeriodEnd(subscription: Stripe.Subscription): Date | null {
  const ends = subscription.items.data.map((item) => item.current_period_end);
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
}

export function canFinalizePendingWorkspaceSubscription(status: string): boolean {
  return status === "active";
}

export function isSettledWorkspaceCheckout(session: Pick<Stripe.Checkout.Session, "mode" | "status" | "payment_status">): boolean {
  return session.mode === "subscription" && session.status === "complete" &&
    (session.payment_status === "paid" || session.payment_status === "no_payment_required");
}

/** Recover a checkout if the webhook is late or unavailable, using the stored Stripe session only. */
export async function reconcilePendingWorkspaceCheckout(checkout: {
  id: string;
  userId: string;
  stripeCheckoutSessionId: string;
}): Promise<void> {
  const stripe = getStripeClient();
  if (!stripe) throw new Error("Stripe is not configured");
  const session = await stripe.checkout.sessions.retrieve(
    checkout.stripeCheckoutSessionId,
    { expand: ["subscription"] },
    { timeout: 8_000, maxNetworkRetries: 0 },
  );
  if (session.id !== checkout.stripeCheckoutSessionId ||
      session.metadata?.pending_workspace_checkout_id !== checkout.id ||
      session.metadata?.user_id !== checkout.userId ||
      session.mode !== "subscription") {
    throw new Error("Pending workspace checkout session mismatch");
  }
  if (session.status === "expired") {
    await prisma.pendingWorkspaceCheckout.updateMany({
      where: { id: checkout.id, status: { in: ["pending", "awaiting_payment"] }, teamId: null },
      data: { status: "expired", nameKey: null },
    });
    return;
  }
  const subscription = session.subscription;
  if (session.status !== "complete" || !subscription || typeof subscription === "string") return;
  if (!isSettledWorkspaceCheckout(session) || !canFinalizePendingWorkspaceSubscription(subscription.status)) {
    await markPendingWorkspaceCheckoutAwaitingPayment(checkout.id, session.id, subscription.id);
    return;
  }
  await finalizePendingWorkspaceCheckout(session, subscription);
}

export async function markPendingWorkspaceCheckoutAwaitingPayment(
  checkoutId: string,
  sessionId: string,
  subscriptionId: string,
): Promise<void> {
  await prisma.pendingWorkspaceCheckout.updateMany({
    where: { id: checkoutId, status: "pending", teamId: null },
    data: {
      status: "awaiting_payment",
      stripeCheckoutSessionId: sessionId,
      stripeSubscriptionId: subscriptionId,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
}

export async function createPendingWorkspaceCheckout(opts: {
  userId: string;
  userEmail: string | null | undefined;
  name: string;
  industry?: string | null;
  location?: string | null;
  plan: "pro" | "operations";
  playToken?: string | null;
}): Promise<CreatePendingWorkspaceCheckoutResult> {
  const name = normalizeTeamName(opts.name);
  if (!name) {
    return { ok: false, status: 400, code: "VALIDATION_ERROR", message: "Name is required" };
  }
  const location = normalizeWorkspaceLocation(opts.location ?? null);
  if (!location.ok) {
    return { ok: false, status: 400, code: "VALIDATION_ERROR", message: location.message };
  }
  const eligibility = await getWorkspaceTrialEligibility(opts.userId, opts.userEmail);
  if (eligibility.canStartWorkspaceTrial) {
    return {
      ok: false,
      status: 409,
      code: "TRIAL_AVAILABLE",
      message: "Your free workspace trial is still available.",
    };
  }
  if (await isTeamNameTakenForUser(name, opts.userId)) {
    return {
      ok: false,
      status: 409,
      code: "TEAM_NAME_TAKEN",
      message: "You already have a workspace with this name. Pick a different name.",
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: opts.userId },
    select: { timezone: true },
  });
  if (!user) {
    return { ok: false, status: 400, code: "USER_NOT_FOUND", message: "Your account could not be found." };
  }

  const nameKey = pendingWorkspaceNameKey(opts.userId, name);
  const now = new Date();
  await prisma.pendingWorkspaceCheckout.updateMany({
    where: { nameKey, status: "pending", expiresAt: { lte: now } },
    data: { status: "expired", nameKey: null },
  });
  const reserved = await prisma.pendingWorkspaceCheckout.findUnique({
    where: { nameKey },
    select: { id: true },
  });
  if (reserved) {
    return {
      ok: false,
      status: 409,
      code: "TEAM_NAME_TAKEN",
      message: "A workspace with this name is currently being created. Pick a different name.",
    };
  }

  const expiresAt = new Date(now.getTime() + CHECKOUT_TTL_MS);
  let draft;
  try {
    draft = await prisma.pendingWorkspaceCheckout.create({
      data: {
        userId: opts.userId,
        name,
        nameKey,
        industry: opts.industry?.trim().slice(0, 120) || null,
        location: location.value,
        timezone: resolveTimeZone(user.timezone),
        plan: opts.plan === "operations" ? "operations" : "team",
        expiresAt,
      },
      select: { id: true },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      return {
        ok: false,
        status: 409,
        code: "TEAM_NAME_TAKEN",
        message: "A workspace with this name is currently being created. Pick a different name.",
      };
    }
    throw error;
  }

  const session = await createPendingWorkspaceCheckoutSession({
    checkoutId: draft.id,
    userId: opts.userId,
    userEmail: opts.userEmail,
    plan: opts.plan,
    expiresAt,
    playToken: opts.playToken,
  });
  if ("error" in session) {
    await prisma.pendingWorkspaceCheckout.delete({ where: { id: draft.id } }).catch(() => undefined);
    return { ok: false, status: session.status, code: session.error.code, message: session.error.message };
  }

  await prisma.pendingWorkspaceCheckout.update({
    where: { id: draft.id },
    data: { stripeCheckoutSessionId: session.stripeCheckoutSessionId },
  });
  return { ok: true, checkoutId: draft.id, url: session.url, expiresAt };
}

export async function finalizePendingWorkspaceCheckout(
  session: Stripe.Checkout.Session,
  subscription: Stripe.Subscription,
): Promise<{ teamId: string } | null> {
  const checkoutId =
    session.metadata?.pending_workspace_checkout_id?.trim() ||
    subscription.metadata?.pending_workspace_checkout_id?.trim() ||
    "";
  if (!checkoutId || !isSettledWorkspaceCheckout(session) || !canFinalizePendingWorkspaceSubscription(subscription.status)) return null;

  const existing = await prisma.pendingWorkspaceCheckout.findUnique({
    where: { id: checkoutId },
    select: { teamId: true, stripeCheckoutSessionId: true },
  });
  if (!existing) return null;
  if (existing.teamId) return { teamId: existing.teamId };
  if (existing.stripeCheckoutSessionId && existing.stripeCheckoutSessionId !== session.id) {
    throw new Error("Pending workspace checkout session mismatch");
  }

  const customerId = stripeCustomerIdOfSubscription(subscription);
  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.pendingWorkspaceCheckout.updateMany({
      // A paid Stripe session may have completed before the local reservation
      // expired even if its webhook arrived late (or never arrived).
      where: { id: checkoutId, status: { in: ["pending", "awaiting_payment", "expired"] }, teamId: null },
      data: { status: "processing" },
    });
    if (claimed.count !== 1) {
      return tx.pendingWorkspaceCheckout.findUnique({
        where: { id: checkoutId },
        select: { teamId: true },
      });
    }

    const draft = await tx.pendingWorkspaceCheckout.findUniqueOrThrow({ where: { id: checkoutId } });
    let inviteCode = Math.random().toString(36).slice(2, 10).toUpperCase();
    while (await tx.team.findUnique({ where: { inviteCode } })) {
      inviteCode = Math.random().toString(36).slice(2, 10).toUpperCase();
    }
    const team = await tx.team.create({
      data: {
        name: draft.name,
        industry: draft.industry,
        location: draft.location,
        timezone: draft.timezone,
        inviteCode,
      },
    });
    await tx.teamMember.create({
      data: { userId: draft.userId, teamId: team.id, role: "owner" },
    });
    await tx.teamSubscription.create({
      data: {
        teamId: team.id,
        plan: draft.plan,
        status: "active",
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        currentPeriodEnd: currentPeriodEnd(subscription),
      },
    });
    await tx.pendingWorkspaceCheckout.update({
      where: { id: checkoutId },
      data: {
        status: "completed",
        nameKey: null,
        stripeCheckoutSessionId: session.id,
        stripeSubscriptionId: subscription.id,
        teamId: team.id,
        completedAt: new Date(),
      },
    });
    return { teamId: team.id };
  });

  if (!result?.teamId) return null;
  const stripe = getStripeClient();
  if (stripe) {
    await stripe.subscriptions.update(subscription.id, {
      metadata: {
        ...subscription.metadata,
        pending_workspace_checkout_id: checkoutId,
        team_id: result.teamId,
      },
    }, { timeout: 5_000, maxNetworkRetries: 0 }).catch((error: unknown) => {
      // Provisioning is already committed. Subscription webhooks can look up the team by checkout.
      console.warn("[workspace-checkout] Failed to sync subscription metadata", checkoutId, error);
    });
  }
  return { teamId: result.teamId };
}

export async function expirePendingWorkspaceCheckouts(now = new Date()): Promise<number> {
  const result = await prisma.pendingWorkspaceCheckout.updateMany({
    where: { status: { in: ["pending", "awaiting_payment"] }, expiresAt: { lte: now } },
    data: { status: "expired", nameKey: null },
  });
  return result.count;
}
