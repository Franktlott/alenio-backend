import { describe, expect, test } from "bun:test";
import { canFinalizePendingWorkspaceSubscription, isSettledWorkspaceCheckout } from "./pending-workspace-checkout";

describe("pending paid workspace checkout", () => {
  test("creates a workspace only for an active paid subscription", () => {
    expect(canFinalizePendingWorkspaceSubscription("active")).toBe(true);
    expect(canFinalizePendingWorkspaceSubscription("trialing")).toBe(false);
    expect(canFinalizePendingWorkspaceSubscription("incomplete")).toBe(false);
    expect(canFinalizePendingWorkspaceSubscription("past_due")).toBe(false);
    expect(canFinalizePendingWorkspaceSubscription("canceled")).toBe(false);
  });

  test("requires a completed Stripe subscription checkout with settled payment", () => {
    const paid = { mode: "subscription", status: "complete", payment_status: "paid" } as const;
    expect(isSettledWorkspaceCheckout(paid)).toBe(true);
    expect(isSettledWorkspaceCheckout({ ...paid, payment_status: "no_payment_required" })).toBe(true);
    expect(isSettledWorkspaceCheckout({ ...paid, payment_status: "unpaid" })).toBe(false);
    expect(isSettledWorkspaceCheckout({ ...paid, status: "open" })).toBe(false);
    expect(isSettledWorkspaceCheckout({ ...paid, status: "expired" })).toBe(false);
    expect(isSettledWorkspaceCheckout({ ...paid, mode: "setup" })).toBe(false);
  });
});
