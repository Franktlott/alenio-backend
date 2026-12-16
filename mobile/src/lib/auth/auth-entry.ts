import { InteractionManager } from "react-native";
import { router } from "expo-router";
import type { QueryClient } from "@tanstack/react-query";
import { agentDebugLog } from "@/lib/auth/auth-client";
import { resolveAuthenticatedDestination } from "@/lib/no-workspace-routing";

/** Authenticated home route after session + `/api/me` are ready. */
export function mobileHomeHref(_isAdmin: boolean) {
  // Platform admins use the regular app; open Admin from Profile when needed.
  return "/(app)/home";
}

/** Coalesce overlapping post-auth navigations (layout + sign-in both used to fire). */
let homeNavGeneration = 0;

/** Navigate after Stack.Protected mounts the authenticated stack (never call from render). */
export function navigateToMobileHomeWithRetry(isAdmin: boolean, queryClient?: QueryClient) {
  const generation = ++homeNavGeneration;
  let finished = false;
  const timers: ReturnType<typeof setTimeout>[] = [];

  const attempt = async (label: string) => {
    if (finished || generation !== homeNavGeneration) return;
    try {
      const destination = await resolveAuthenticatedDestination(isAdmin, queryClient);
      if (finished || generation !== homeNavGeneration) return;
      finished = true;
      router.replace(destination as never);
      agentDebugLog("nav attempt", {
        runId: "auth-simplify-v4",
        hypothesisId: "H4",
        label,
        destination,
      });
    } catch {
      // expo-router can throw if the target stack is not mounted yet
    }
  };

  void attempt("immediate");
  InteractionManager.runAfterInteractions(() => {
    void attempt("afterInteractions");
  });
  // One delayed retry only — older multi-timers felt like the app "refreshing".
  timers.push(setTimeout(() => void attempt("t+400"), 400));

  return () => {
    // Clear pending retries only. Do NOT cancel an in-flight resolve —
    // layout effect cleanup on pathname flicker (/welcome → /) was aborting
    // a successful destination and leaving the index spinner forever.
    timers.forEach(clearTimeout);
  };
}

export const AUTH_ENTRY_PREFIXES = [
  "/",
  "/welcome",
  "/sign-in",
  "/sign-up",
  "/auth-callback",
  "/verify-otp",
  "/forgot-password",
  "/verify-reset-code",
  "/reset-password",
] as const;

export function isAuthEntryPath(pathname: string) {
  return AUTH_ENTRY_PREFIXES.some(
    (entry) => pathname === entry || (entry !== "/" && pathname.startsWith(`${entry}/`))
  );
}
