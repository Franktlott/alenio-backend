import type { Context } from "hono";
import Stripe from "stripe";
import { env } from "../env";
import { prisma } from "../prisma";
import {
  applySubscriptionFromStripeSubscription,
  getStripeClient,
  stripeCustomerIdOfSubscription,
} from "../lib/stripe-billing";
import { completeOwnershipTransferFromSetupSession } from "../lib/ownership-transfer";
import { recordPaidInvoiceForPlay, recordRefundForPlay } from "../lib/play-external-links";
import {
  finalizePendingWorkspaceCheckout,
  isSettledWorkspaceCheckout,
  markPendingWorkspaceCheckoutAwaitingPayment,
} from "../lib/pending-workspace-checkout";

export async function handleStripeWebhook(c: Context): Promise<Response> {
  const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripe = getStripeClient();
  if (!secret || !stripe) {
    console.error("[stripe/webhook] Missing STRIPE_WEBHOOK_SECRET or STRIPE_SECRET_KEY");
    return c.json({ error: "Billing not configured" }, 503);
  }

  const sig = c.req.header("stripe-signature");
  if (!sig) {
    return c.json({ error: "Missing stripe-signature" }, 400);
  }

  const rawBody = await c.req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, sig, secret);
  } catch (err) {
    console.error("[stripe/webhook] Signature verification failed:", err);
    return c.json({ error: "Invalid signature" }, 400);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "setup") {
          await completeOwnershipTransferFromSetupSession(session);
          break;
        }
        if (session.mode !== "subscription") break;
        const pendingCheckoutId = session.metadata?.pending_workspace_checkout_id?.trim();
        if (pendingCheckoutId) {
          const subRef = session.subscription;
          const subId = typeof subRef === "string" ? subRef : subRef?.id;
          if (!subId) {
            throw new Error("Pending workspace checkout completed without a subscription");
          }
          const subscription = await stripe.subscriptions.retrieve(subId, {
            expand: ["items.data"],
          });
          if (!isSettledWorkspaceCheckout(session) || subscription.status !== "active") {
            await markPendingWorkspaceCheckoutAwaitingPayment(
              pendingCheckoutId,
              session.id,
              subscription.id,
            );
            break;
          }
          const finalized = await finalizePendingWorkspaceCheckout(session, subscription);
          if (!finalized) throw new Error("Active pending workspace checkout could not be finalized");
          break;
        }
        const teamId =
          session.metadata?.team_id?.trim() ||
          (typeof session.client_reference_id === "string" ? session.client_reference_id.trim() : "") ||
          "";
        const subRef = session.subscription;
        const subId = typeof subRef === "string" ? subRef : subRef?.id;
        if (!teamId || !subId) {
          console.error("[stripe/webhook] checkout.session.completed missing team_id or subscription", {
            teamId,
            subId,
            hasMetadata: !!session.metadata?.team_id,
            clientReferenceId: session.client_reference_id ?? null,
          });
          break;
        }
        const customerRaw = session.customer;
        const customerIdFromSession =
          typeof customerRaw === "string"
            ? customerRaw
            : customerRaw && "id" in customerRaw
              ? (customerRaw as { id: string }).id
              : null;
        const subscription = await stripe.subscriptions.retrieve(subId, {
          expand: ["items.data"],
        });
        const customerId = customerIdFromSession ?? stripeCustomerIdOfSubscription(subscription);
        await applySubscriptionFromStripeSubscription(teamId, customerId, subscription);
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const raw = event.data.object as Stripe.Subscription;
        const pendingCheckoutId = raw.metadata?.pending_workspace_checkout_id?.trim();
        const checkout = !raw.metadata?.team_id?.trim() && pendingCheckoutId
          ? await prisma.pendingWorkspaceCheckout.findUnique({
              where: { id: pendingCheckoutId, stripeSubscriptionId: raw.id },
              select: { teamId: true },
            })
          : null;
        const teamId = raw.metadata?.team_id?.trim() || checkout?.teamId;
        if (!teamId) {
          console.warn(`[stripe/webhook] ${event.type} missing metadata.team_id`, raw.id);
          break;
        }
        const subscription = await stripe.subscriptions.retrieve(raw.id, { expand: ["items.data"] });
        const customerId = stripeCustomerIdOfSubscription(subscription);
        await applySubscriptionFromStripeSubscription(teamId, customerId, subscription);
        break;
      }
      case "invoice.paid": {
        await recordPaidInvoiceForPlay(stripe, event.data.object as Stripe.Invoice);
        break;
      }
      case "charge.refunded": {
        await recordRefundForPlay(stripe, event.data.object as Stripe.Charge);
        break;
      }
      default:
        break;
    }
  } catch (err) {
    console.error("[stripe/webhook] Handler error:", event.type, err);
    return c.json({ error: "Webhook handler failed" }, 500);
  }

  return c.json({ received: true });
}
