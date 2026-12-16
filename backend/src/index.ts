import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { correlationMiddleware } from "./middleware/correlation";
import type { GetStartedCompletionResponse } from "./types";
import { env } from "./env";
import { senecaAvailable, senecaDiagnostics } from "./lib/seneca-openai";
import {
  maxUploadBytesForContentType,
  uploadTooLargeMessage,
} from "./lib/upload-limits";
import {
  getSessionFromHeaders,
  type AppSession,
  type AppUser,
  verifyEmailPassword,
} from "./auth";
import {
  confirmEmailChange,
  normalizeEmailInput,
  requestEmailChange,
} from "./lib/email-change";
import { prisma } from "./prisma";
import { sampleRouter } from "./routes/sample";
import { teamsRouter } from "./routes/teams";
import { workspaceCheckoutsRouter } from "./routes/workspace-checkouts";
import { goLeaderPinRouter } from "./routes/go-leader-pin";
import { tasksRouter } from "./routes/tasks";
import { myTasksRouter } from "./routes/my-tasks";
import { messagesRouter } from "./routes/messages";
import { dmsRouter } from "./routes/dms";
import {
  connectionsRouter,
  describeConnectionStatus,
} from "./routes/connections";
import { presenceRouter } from "./routes/presence";
import {
  DEFAULT_MESSAGE_PRIVACY,
  buildConnectionPairKey,
  evaluateUserSearchMessagePermission,
  isMessagePrivacy,
} from "./lib/messaging-permission";
import { templatesRouter } from "./routes/templates";
import { oneOnOneTemplatesRouter } from "./routes/one-on-one-templates";
import { checkInTemplateLibraryRouter } from "./routes/check-in-template-library";
import { oneOnOneMeetingsRouter } from "./routes/one-on-one-meetings";
import checkInRecordingsRouter from "./routes/check-in-recordings";
import {
  sweepExpiredRecordingAudio,
  sweepStalledRecordings,
} from "./lib/check-in-recording-service";
import { joinRequestsRouter } from "./routes/join-requests";
import { ownershipTransfersRouter } from "./routes/ownership-transfers";
import { calendarRouter, initMeetingReminders } from "./routes/calendar";
import { subscriptionRouter } from "./routes/subscription";
import { mobileBillingRouter } from "./routes/mobile-billing";
import { activityRouter } from "./routes/activity";
import { userActivityRouter } from "./routes/user-activity";
import { networkUpdatesRouter } from "./routes/network-updates";
import { feedRouter } from "./routes/feed";
import { organizationsRouter, ssoPublicRouter } from "./routes/organizations";
import { orgGoRouter } from "./routes/org-go";
import { scimRouter } from "./routes/scim";

import { topicsRouter } from "./routes/topics";
import { adminRouter } from "./routes/admin";
import { adminApiRouter } from "./routes/admin-api";
import { adminDiscoverRouter } from "./routes/admin-discover";
import { adminHomeInsightsRouter } from "./routes/admin-home-insights";
import { adminHomeWorkspaceRouter } from "./routes/admin-home-workspace";
import { adminFeedPostsRouter } from "./routes/admin-feed-posts";
import { adminFeaturedContentRouter } from "./routes/admin-featured-content";
import { homeInsightsRouter } from "./routes/home-insights";
import { homeWorkspaceRouter } from "./routes/home-workspace";
import { adminNotificationsRouter } from "./routes/admin-notifications";
import { adminPricingRouter, publicPlansRouter } from "./routes/admin-pricing";
import { ensureBillingPlansSchema } from "./lib/ensure-billing-plans-schema";
import { ensurePlayLinksSchema } from "./lib/ensure-play-links-schema";
import { retryPlayReports } from "./lib/play-external-links";
import { loadBillingPlans } from "./lib/billing-plans";
import { discoverRouter } from "./routes/discover";
import { adminSenecaStudioRouter } from "./routes/admin-seneca-studio";
import { webRouter } from "./routes/web-app";
import { handleStripeWebhook } from "./routes/stripe-webhook";
import { pollsRouter } from "./routes/polls";
import { videoRouter } from "./routes/video";
import { usersRouter } from "./routes/users";
import { ogPreviewRouter } from "./routes/og-preview";
import { stockPhotosRouter } from "./routes/stock-photos";
import { feedbackRouter } from "./routes/feedback";
import { sendPushNotificationsStrict } from "./lib/push";
import { getDatabasePublicSummary } from "./lib/database-public-summary";
import { isBetterAuthMounted } from "./lib/better-auth-status";
import { syncAppUserFromAuth } from "./lib/ensure-app-user";
import { deleteAppUserCompletely } from "./lib/delete-app-user";
import {
  assertAccountDeletionAllowed,
  getAccountDeletionReadiness,
} from "./lib/account-deletion-readiness";
import {
  deleteReplacedStorageObject,
  deleteStorageObjectByUrlIfOwned,
  isFirebaseStorageConfigured,
  parseOwnedStorageObjectFromUrl,
  uploadFileToFirebaseStorage,
} from "./lib/firebase-storage";
import { cleanupOrphanUserUploads } from "./lib/orphan-upload-cleanup";
import { syncPrismaSchemaOnStartup } from "./lib/sync-prisma-schema";
import { ensureOneOnOneSchema } from "./lib/ensure-one-on-one-schema";
import { ensureOpenCheckInSchema } from "./lib/ensure-open-check-in-schema";
import { ensureCheckInAudioRetentionSchema } from "./lib/ensure-check-in-audio-retention-schema";
import { ensureFollowUpDraftsSchema } from "./lib/ensure-follow-up-drafts-schema";
import { ensureDevelopmentPlanSchema } from "./lib/ensure-development-plan-schema";
import { ensureTeamInviteSchema } from "./lib/ensure-team-invite-schema";
import { ensureRecurrenceSeriesSchema } from "./lib/ensure-recurrence-series-schema";
import { ensureUserTimezoneSchema } from "./lib/ensure-user-timezone-schema";
import { ensureAccountTypeSchema } from "./lib/ensure-account-type-schema";
import { ensureStaffRolesSchema } from "./lib/ensure-staff-roles-schema";
import { effectiveStaffRole, roleHasAbility, staffAccessFields } from "./lib/staff-roles";
import { ensureDiscoverSchema } from "./lib/ensure-discover-schema";
import { ensureHomeInsightSchema } from "./lib/ensure-home-insight-schema";
import { ensureHomeWorkspaceSchema } from "./lib/ensure-home-workspace-schema";
import { ensureNetworkWelcomeSchema } from "./lib/ensure-network-welcome-schema";
import { ensurePushCampaignSchema } from "./lib/ensure-push-campaign-schema";
import { recordPushCampaignOpen, runDuePushCampaigns } from "./lib/push-campaigns";
import { applyPlatformAdminAllowlist } from "./lib/platform-admin-allowlist";
import { ensureTeamTimezoneSchema } from "./lib/ensure-team-timezone-schema";
import { ensureTeamNameSchema } from "./lib/ensure-team-name-schema";
import { ensureCalendarApprovalSchema } from "./lib/ensure-calendar-approval-schema";
import { ensureCalendarEventImageSchema } from "./lib/ensure-calendar-event-image-schema";
import { ensureCalendarOneOnOneSchema } from "./lib/ensure-calendar-one-on-one-schema";
import { ensureWorkplaceStandardsSchema } from "./lib/ensure-workplace-standards-schema";
import { ensureGoLoginSchema } from "./lib/ensure-go-login-schema";
import { ensureWorkplaceAlertsSchema } from "./lib/ensure-workplace-alerts-schema";
import { ensureGoFrontendSettingsSchema } from "./lib/ensure-go-frontend-settings-schema";
import { ensureTeamCoverImageSchema } from "./lib/ensure-team-cover-image-schema";
import { ensureGoLeaderPinSchema } from "./lib/ensure-go-leader-pin-schema";
import { ensureWorkspaceModulesSchema } from "./lib/ensure-workspace-modules-schema";
import { ensureSubscriptionCancelSchema } from "./lib/ensure-subscription-cancel-schema";
import { ensureWorkspaceTrialSchema } from "./lib/ensure-workspace-trial-schema";
import { ensureWorkspaceTrialPolicySchema } from "./lib/ensure-workspace-trial-policy-schema";
import { ensureWorkspaceProfileSchema } from "./lib/ensure-workspace-profile-schema";
import { ensureOwnershipTransferSchema } from "./lib/ensure-ownership-transfer-schema";
import { ensureConversationTeamSchema } from "./lib/ensure-conversation-team-schema";
import { ensureWorkspaceChatSchema } from "./lib/ensure-workspace-chat-schema";
import { ensureDmPairKeySchema } from "./lib/ensure-dm-pair-key-schema";
import { ensureConversationHiddenSchema } from "./lib/ensure-conversation-hidden-schema";
import { ensureChatCallSchema } from "./lib/ensure-chat-call-schema";
import { ensureUsernameSchema } from "./lib/ensure-username-schema";
import { ensureGetStartedSchema } from "./lib/ensure-get-started-schema";
import { ensureConnectionsSchema } from "./lib/ensure-connections-schema";
import { ensurePresenceSchema } from "./lib/ensure-presence-schema";
import { ensureMomentumSchema } from "./lib/ensure-momentum-schema";
import { ensureAccountActivitySchema } from "./lib/ensure-account-activity-schema";
import { ensurePublicProfileSchema } from "./lib/ensure-public-profile-schema";
import { ensureProfilePhotosSchema } from "./lib/ensure-profile-photos-schema";
import {
  normalizeProfileHeaderFocus,
  normalizeProfileHeaderImage,
  validatePublicProfileUpdate,
} from "./lib/public-profile";
import {
  isUniqueConstraintError,
  usernameCooldownRemainingDays,
  validateUsername,
} from "./lib/username";
import { ensureGroupParticipantRolesSchema } from "./lib/ensure-group-participant-roles-schema";
import { ensureCalendarConnectionSchema } from "./lib/ensure-calendar-connection-schema";
import { ensureTopicImageSchema } from "./lib/ensure-topic-image-schema";
import { ensureNotificationPreferencesSchema } from "./lib/ensure-notification-preferences-schema";
import { ensurePinnedMessageSchema } from "./lib/ensure-pinned-message-schema";
import { ensureConversationImageSchema } from "./lib/ensure-conversation-image-schema";
import { ensureTaskArchiveSchema } from "./lib/ensure-task-archive-schema";
import { ensureTaskKindSchema } from "./lib/ensure-task-kind-schema";
import { ensureTaskAttachmentsSchema } from "./lib/ensure-task-attachments-schema";
import { ensureTaskNotesSchema } from "./lib/ensure-task-notes-schema";
import { ensureActivityCommentsSchema } from "./lib/ensure-activity-comments-schema";
import { ensureNetworkUpdateHidesSchema } from "./lib/ensure-network-update-hides-schema";
import { ensureActivityAudienceSchema } from "./lib/ensure-activity-audience-schema";
import { ensureTeamHealthSnapshotSchema } from "./lib/ensure-team-health-snapshot-schema";
import { ensureSenecaTeamBriefSchema } from "./lib/ensure-seneca-team-brief-schema";
import { ensureWalksSchema } from "./lib/ensure-walks-schema";
import { ensureBetterAuthSchema } from "./lib/ensure-better-auth-schema";
import { ensureOrganizationSchema } from "./lib/ensure-organization-schema";
import { ensureOrgGoSchema } from "./lib/ensure-org-go-schema";
import { ensureSenecaStudioSchema } from "./lib/ensure-seneca-studio-schema";
import { ensureSenecaConversationSchema } from "./lib/ensure-seneca-conversation-schema";
import { cleanupExpiredSenecaConversations } from "./lib/seneca-conversation-cleanup";
import { webPublicBaseUrl } from "./lib/web-public-url";
import { calendarConnectionsRouter } from "./routes/calendar-connections";
import { developmentGoalsRouter } from "./routes/development-goals";
import { senecaRouter } from "./routes/seneca";
import { senecaTeamRouter } from "./routes/seneca-team";
import { senecaUnifiedRouter } from "./routes/seneca-unified";
import { senecaConversationsRouter } from "./routes/seneca-conversations";
import { senecaFocusRouter } from "./routes/seneca-focus";
import { senecaStudioRouter } from "./routes/seneca-studio";
import { memberNextActionRouter } from "./routes/member-next-action";
import { teamInvitesPublicRouter } from "./routes/team-invites";
import { enterpriseInvitesPublicRouter } from "./routes/enterprise-invites";
import { publicChecklistHubsRouter } from "./routes/public-checklist-hubs";
import { publicGoLinkRouter } from "./routes/public-go-link";
import { publicGoWalksRouter } from "./routes/public-go-walks";
import { walksRouter } from "./routes/walks";
import { formScheduleService, formsRouter } from "./routes/forms";
import { ensureFormsSchema, formsDatabaseSchema } from "./lib/forms/migrate";
import { teamHealthHistoryRouter } from "./routes/team-health-history";
import { teamMomentumRouter } from "./routes/team-momentum";
import { teamWeatherRouter } from "./routes/team-weather";
import { captureMissingDailyTeamHealthSnapshots } from "./lib/team-health-snapshots";
import { isValidTimeZone } from "./lib/timezone";
import { redeemPendingInvitesForUser } from "./lib/team-invites";
import { redeemPendingOrganizationSignupInvitesForUser } from "./lib/enterprise-signup-invite";
import { workspaceReadOnlyMiddleware } from "./middleware/workspace-read-only";
import {
  assertWorkspaceCanWrite,
  expireEndedWorkspaceTrials,
  workspaceReadOnlyError,
} from "./lib/workspace-access";
import { getWorkspaceTrialEligibility } from "./lib/workspace-trial-policy";
import { expirePendingWorkspaceCheckouts } from "./lib/pending-workspace-checkout";

const isProduction = env.NODE_ENV === "production";

/** Railway runs additive schema patches in preDeploy; avoid a full `db push` in prod. */
if (!isProduction) {
  syncPrismaSchemaOnStartup();
}

/** Dev safety net + prod fallback when preDeploy db push missed a table. */
const startupSchemaReady = Promise.all([
  ensureBetterAuthSchema(prisma),
  ensureFormsSchema(prisma, formsDatabaseSchema(env.DATABASE_URL))
    .then(() => console.log("[forms] Forms ready: verified all six tables"))
    .catch((error) => {
      console.error("[forms] ensureFormsSchema failed:", error);
    }),
  // Read by syncAppUserFromAuth on every authenticated request, so it cannot be environment-gated.
  ensureUsernameSchema(prisma),
  // Workspace boundaries depend on both additive timezone columns in every environment.
  ensureUserTimezoneSchema(prisma).then(() => ensureTeamTimezoneSchema(prisma)),
  ensureTeamNameSchema(prisma),
  ensureAccountTypeSchema(prisma).then(() =>
    ensureStaffRolesSchema(prisma)
      .then(() => ensureDiscoverSchema(prisma))
      .then(() =>
        ensureHomeInsightSchema(prisma).catch((error) => {
          console.error("[startup] ensureHomeInsightSchema failed:", error);
        }),
      )
      .then(() =>
        ensureHomeWorkspaceSchema(prisma).catch((error) => {
          console.error("[startup] ensureHomeWorkspaceSchema failed:", error);
        }),
      )
      .then(() => applyPlatformAdminAllowlist(prisma))
      .then(() =>
        ensureNetworkWelcomeSchema(prisma).catch((error) => {
          console.error("[startup] ensureNetworkWelcomeSchema failed:", error);
        }),
      )
  ),
  ensureGetStartedSchema(prisma),
  // Admin push campaigns and the notifProductUpdates column read by every push send.
  ensurePushCampaignSchema(prisma),
  // Checkout reads the plan's current Stripe price from here, so it must be loaded in every environment.
  ensureBillingPlansSchema(prisma).then(() => loadBillingPlans()),
  // Android Stripe sales are queued here for Google Play reporting.
  ensurePlayLinksSchema(prisma),
  // Backs messaging permission checks on chat paths shared by both environments.
  ensureConnectionsSchema(prisma),
  ensurePresenceSchema(prisma),
  // Momentum lifecycle is used in every environment and must be additive.
  ensureMomentumSchema(prisma),
  // Task kinds and immutable eligibility snapshots must exist in every environment.
  ensureRecurrenceSeriesSchema(prisma)
    .then(() => ensureTaskKindSchema(prisma))
    .then(() => ensureTaskAttachmentsSchema(prisma)),
  ensurePublicProfileSchema(prisma),
  // Profile galleries are read on every public profile view.
  ensureProfilePhotosSchema(prisma),
  // Relaxes TeamActivity.teamId so account-level activity can be written.
  ensureAccountActivitySchema(prisma)
    .then(() => ensureNetworkUpdateHidesSchema(prisma))
    .then(() => ensureActivityAudienceSchema(prisma)),
  ensureTeamHealthSnapshotSchema(prisma),
  ensureSenecaTeamBriefSchema(prisma),
  ensureOrganizationSchema(prisma),
  ensureOrgGoSchema(prisma),
  ensureSenecaStudioSchema(prisma).then(() =>
    ensureSenecaConversationSchema(prisma),
  ),
  ensureWorkspaceTrialSchema(prisma),
  ensureWorkspaceTrialPolicySchema(prisma),
  ensureWorkspaceProfileSchema(prisma),
  // Development goals are used in production and require additive schema upgrades.
  ensureDevelopmentPlanSchema(prisma),
  // Check-in history and follow-up task relations are read in every environment.
  ensureOneOnOneSchema(prisma),
  ensureCalendarEventImageSchema(prisma),
  // Open check-ins record without a template, so templateId must allow null.
  ensureOpenCheckInSchema(prisma),
  // Recorded audio is kept for seven days and needs its retention columns.
  ensureCheckInAudioRetentionSchema(prisma),
  // Draft check-ins hold follow-up tasks before they become real tasks.
  ensureFollowUpDraftsSchema(prisma),
  // Invites are used in every environment; keep additive role upgrades production-safe.
  ensureTeamInviteSchema(prisma),
  ...(isProduction
    ? [
        ensureGoLoginSchema(prisma),
        ensureWorkplaceAlertsSchema(prisma),
        ensureGoFrontendSettingsSchema(prisma),
        ensureTeamCoverImageSchema(prisma),
        ensureGoLeaderPinSchema(prisma),
        ensureWorkspaceModulesSchema(prisma),
        ensureWalksSchema(prisma),
        ensureSubscriptionCancelSchema(prisma),
        ensureOwnershipTransferSchema(prisma),
        ensureConversationTeamSchema(prisma),
        ensureWorkspaceChatSchema(prisma),
        ensureDmPairKeySchema(prisma),
        ensureConversationHiddenSchema(prisma),
        ensureChatCallSchema(prisma),
        ensureGroupParticipantRolesSchema(prisma),
        ensureCalendarOneOnOneSchema(prisma),
        ensureTopicImageSchema(prisma),
        ensureNotificationPreferencesSchema(prisma),
        ensurePinnedMessageSchema(prisma),
        ensureConversationImageSchema(prisma),
        ensureTaskArchiveSchema(prisma),
        ensureTaskNotesSchema(prisma),
        ensureActivityCommentsSchema(prisma),
      ]
    : [
        ensureCalendarApprovalSchema(prisma),
        ensureCalendarOneOnOneSchema(prisma),
        ensureWorkplaceStandardsSchema(prisma),
        ensureCalendarConnectionSchema(prisma),
        ensureGoLoginSchema(prisma),
        ensureWorkplaceAlertsSchema(prisma),
        ensureGoFrontendSettingsSchema(prisma),
        ensureTeamCoverImageSchema(prisma),
        ensureGoLeaderPinSchema(prisma),
        ensureWorkspaceModulesSchema(prisma),
        ensureWalksSchema(prisma),
        ensureSubscriptionCancelSchema(prisma),
        ensureOwnershipTransferSchema(prisma),
        ensureConversationTeamSchema(prisma),
        ensureWorkspaceChatSchema(prisma),
        ensureDmPairKeySchema(prisma),
        ensureConversationHiddenSchema(prisma),
        ensureChatCallSchema(prisma),
        ensureGroupParticipantRolesSchema(prisma),
        ensureTopicImageSchema(prisma),
        ensureNotificationPreferencesSchema(prisma),
        ensurePinnedMessageSchema(prisma),
        ensureConversationImageSchema(prisma),
        ensureTaskArchiveSchema(prisma),
        ensureTaskNotesSchema(prisma),
        ensureActivityCommentsSchema(prisma),
      ]),
]);

function isFastPublicPath(path: string): boolean {
  return path === "/health" || path === "/api/app-version";
}

function buildHealthPayload() {
  return {
    status: "ok",
    database: getDatabasePublicSummary(),
    buildMarker: env.BACKEND_BUILD_MARKER,
    storageProvider: "firebase",
    storageConfigured: isFirebaseStorageConfigured(),
    senecaConfigured: senecaAvailable(),
    senecaDiagnostics: senecaDiagnostics(),
    /** Secret present (32+ chars) — Better Auth can turn on after boot. */
    betterAuthConfigured: (env.BETTER_AUTH_SECRET?.trim().length ?? 0) >= 32,
    /** Routes mounted successfully after deferred init. */
    betterAuthEnabled: isBetterAuthMounted(),
    /** API accepts Better Auth bearer sessions only (legacy Neon JWT fallback removed). */
    betterAuthSessionVerify: isBetterAuthMounted(),
    /** Microsoft Entra social sign-in configured (MICROSOFT_CLIENT_ID + SECRET). */
    microsoftSignInConfigured: !!(
      env.MICROSOFT_CLIENT_ID?.trim() && env.MICROSOFT_CLIENT_SECRET?.trim()
    ),
    /** Resend API key present — OTP, invites, and feedback emails can send. */
    emailConfigured: !!env.RESEND_API_KEY?.trim(),
    /** Public From address used by Resend (domain must be verified in Resend). */
    emailFrom: env.FROM_EMAIL?.trim() || "noreply@alenio.com",
  };
}

type Variables = {
  user: AppUser | null;
  session: AppSession | null;
  authDebug: {
    authUserFound: boolean;
    matchedBy: "auth_user_id" | "email" | "created" | "none";
    authUserId: string | null;
    authEmail: string | null;
    finalAuthenticatedUserId: string | null;
  } | null;
};

const app = new Hono<{ Variables: Variables }>();
const BACKEND_BUILD_MARKER = env.BACKEND_BUILD_MARKER;

// Fast health for Railway — must not wait on schema/auth startup work.
app.get("/health", (c) => c.json(buildHealthPayload()));

/** Public mobile version gate — soft update nudge + optional force minimum. */
app.get("/api/app-version", (c) => {
  // Prefer live process.env (trimmed) so Railway key typos with trailing spaces still work.
  const read = (name: keyof typeof env | string) => {
    const fromEnv = (env as Record<string, string | undefined>)[name];
    if (fromEnv?.trim()) return fromEnv.trim();
    const direct = process.env[name]?.trim();
    if (direct) return direct;
    for (const [key, value] of Object.entries(process.env)) {
      if (key.trim() === name && value?.trim()) return value.trim();
    }
    return null;
  };

  const bulletsRaw = read("MOBILE_UPDATE_BULLETS");
  const bullets = bulletsRaw
    ? bulletsRaw
        .split(bulletsRaw.includes("\n") ? "\n" : "|")
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  return c.json({
    data: {
      latestVersion: read("MOBILE_LATEST_VERSION"),
      minimumVersion: read("MOBILE_MINIMUM_VERSION") || "0.0.0",
      iosStoreUrl: read("IOS_APP_STORE_URL"),
      androidStoreUrl: read("ANDROID_PLAY_STORE_URL"),
      updateTitle: read("MOBILE_UPDATE_TITLE"),
      bullets,
    },
  });
});

/** Diagnostics + force-sync for Walk Builder tables (public schema). */
app.get("/api/walks-schema-check", async (c) => {
  await startupSchemaReady;
  const ensure = await ensureWalksSchema(prisma);
  return c.json({
    buildMarker: env.BACKEND_BUILD_MARKER,
    ensure,
  });
});

/** Diagnostics + force-sync for collaborative task notes. */
app.get("/api/task-notes-schema-check", async (c) => {
  const ensure = await ensureTaskNotesSchema(prisma);
  if (!ensure.ok) {
    return c.json(
      {
        buildMarker: env.BACKEND_BUILD_MARKER,
        ready: false,
        error: ensure.error,
      },
      500,
    );
  }
  try {
    const count = await prisma.taskNote.count();
    return c.json({
      buildMarker: env.BACKEND_BUILD_MARKER,
      ready: true,
      count,
    });
  } catch (err) {
    console.error("[task-notes-schema-check] failed", err);
    return c.json(
      {
        buildMarker: env.BACKEND_BUILD_MARKER,
        ready: false,
        error: err instanceof Error ? err.message : String(err),
      },
      500,
    );
  }
});

/** Diagnostics: neon_auth schema tables readable for Better Auth? */
app.get("/api/auth-schema-check", async (c) => {
  const ensure = await ensureBetterAuthSchema(prisma);
  const out: Record<string, unknown> = {
    buildMarker: env.BACKEND_BUILD_MARKER,
    betterAuthMounted: isBetterAuthMounted(),
    ensure,
  };
  try {
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'neon_auth'
      ORDER BY table_name
    `;
    out.tables = tables.map((t) => t.table_name);
  } catch (err) {
    out.tablesError = err instanceof Error ? err.message : String(err);
  }
  try {
    const users = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM neon_auth."user"
    `;
    out.userCount = users[0]?.n ?? null;
  } catch (err) {
    out.userCountError = err instanceof Error ? err.message : String(err);
  }
  try {
    const sessions = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM neon_auth.session
    `;
    out.sessionCount = sessions[0]?.n ?? null;
  } catch (err) {
    out.sessionCountError = err instanceof Error ? err.message : String(err);
  }
  try {
    const accounts = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM neon_auth.account WHERE "providerId" = 'credential'
    `;
    out.credentialAccountCount = accounts[0]?.n ?? null;
  } catch (err) {
    out.accountCountError = err instanceof Error ? err.message : String(err);
  }
  return c.json(out);
});

// CORS middleware - validates origin against allowlist
const allowedPatterns = [
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
  // Same Wi‑Fi: iPad / phone testing against a machine IP (Expo, Safari, etc.)
  /^http:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/,
  /^http:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/,
  // Firebase Hosting default hosts (enterprise web on *.web.app / *.firebaseapp.com)
  /^https:\/\/[a-z0-9][a-z0-9-]*[a-z0-9]\.web\.app$/i,
  /^https:\/\/[a-z0-9][a-z0-9-]*[a-z0-9]\.firebaseapp\.com$/i,
  // Production enterprise web (add more custom domains via CORS_ALLOWED_ORIGINS)
  /^https:\/\/(www\.)?alenio\.com$/i,
  /^https:\/\/(www\.)?alenio\.app$/i,
];
const extraOrigins = (env.CORS_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function isOriginAllowed(origin: string): boolean {
  if (extraOrigins.includes(origin)) return true;
  return allowedPatterns.some((re) => re.test(origin));
}

app.use(
  "*",
  cors({
    origin: (origin) => (origin && isOriginAllowed(origin) ? origin : null),
    credentials: true,
  }),
);

// Logging
app.use("*", logger());
app.use("*", correlationMiddleware);

app.onError((err, c) => {
  console.error("[hono] unhandled error", c.req.method, c.req.path, err);
  return c.json(
    {
      error: {
        message: "Something went wrong. Please try again.",
        code: "INTERNAL_ERROR",
      },
    },
    500,
  );
});

async function waitForStartupSchema(
  c: { req: { path: string } },
  next: () => Promise<void>,
) {
  if (isFastPublicPath(c.req.path)) {
    await next();
    return;
  }
  await startupSchemaReady;
  await next();
}

// Wait for startup schema patches before serving API traffic.
app.use("/api/*", waitForStartupSchema);
app.use("/web/*", waitForStartupSchema);
app.use("/admin/*", waitForStartupSchema);
app.use("/scim/*", waitForStartupSchema);

// Stripe webhooks need the raw body for signature verification (must run before JSON parsers on this path only — no global body parser).
app.post("/api/webhooks/stripe", handleStripeWebhook);

// Auth session middleware - populates user/session for all routes
app.use("*", async (c, next) => {
  if (isFastPublicPath(c.req.path)) {
    await next();
    return;
  }
  const session = await getSessionFromHeaders(c.req.raw.headers);
  if (!session) {
    c.set("user", null);
    c.set("session", null);
    c.set("authDebug", {
      authUserFound: false,
      matchedBy: "none",
      authUserId: null,
      authEmail: null,
      finalAuthenticatedUserId: null,
    });
  } else {
    if (session.user.emailVerified === false) {
      c.set("user", null);
      c.set("session", null);
      c.set("authDebug", {
        authUserFound: true,
        matchedBy: "none",
        authUserId: session.user.id,
        authEmail: session.user.email?.trim() ?? null,
        finalAuthenticatedUserId: null,
      });
      await next();
      return;
    }

    const sessionEmail = session.user.email?.trim() ?? null;
    const synced = await syncAppUserFromAuth(session.user);
    const user = synced?.user ?? null;
    const matchedBy: "auth_user_id" | "email" | "created" | "none" =
      synced?.matchedBy ?? "none";

    if (!user) {
      console.error(
        "[auth-middleware] Neon session accepted but Prisma user row was not created or found; see [ensure-app-user] logs. authUserId=",
        session.user.id,
        "email=",
        sessionEmail ?? "null",
      );
      c.set("user", null);
      c.set("session", null);
      c.set("authDebug", {
        authUserFound: true,
        matchedBy: "none",
        authUserId: session.user.id,
        authEmail: sessionEmail,
        finalAuthenticatedUserId: null,
      });
      await next();
      return;
    }
    c.set("user", user);
    c.set("session", session.session);
    c.set("authDebug", {
      authUserFound: true,
      matchedBy,
      authUserId: session.user.id,
      authEmail: sessionEmail,
      finalAuthenticatedUserId: user.id,
    });

    if (user.email) {
      void redeemPendingInvitesForUser(user.id, user.email).catch((err) => {
        console.error(
          "[auth-middleware] redeemPendingInvitesForUser failed:",
          err,
        );
      });
      void redeemPendingOrganizationSignupInvitesForUser(
        user.id,
        user.email,
      ).catch((err) => {
        console.error(
          "[auth-middleware] redeemPendingOrganizationSignupInvitesForUser failed:",
          err,
        );
      });
    }
  }
  await next();
});

app.use("*", workspaceReadOnlyMiddleware);

/** Browsers opening the API port directly see a hint (API has no HTML app at `/`). */
app.get("/", (c) => {
  const incoming = new URL(c.req.url);
  const webBase = webPublicBaseUrl();
  const webLogin = `${webBase}/login`;
  const expectedCallback = `${env.BACKEND_URL.replace(/\/$/, "")}/api/auth/callback/microsoft`;

  // Entra redirect URI must be the callback path — NOT this homepage.
  // Forwarding code+state here would cause Microsoft `invalid_code` (redirect_uri mismatch).
  if (incoming.searchParams.get("code") || incoming.searchParams.get("error")) {
    return c.html(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Microsoft redirect misconfigured</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 560px; margin: 48px auto; padding: 0 20px; color: #0f172a; line-height: 1.5; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; word-break: break-all; }
    a { color: #4f46e5; font-weight: 600; }
  </style>
</head>
<body>
  <h1>Microsoft redirect needs a quick fix</h1>
  <p>Microsoft sent you to the API homepage. In Entra, the <strong>Redirect URI</strong> must be exactly:</p>
  <p><code>${expectedCallback}</code></p>
  <p>Platform type: <strong>Web</strong> (not SPA). Then try again from <a href="${webLogin}">${webLogin}</a>.</p>
</body>
</html>`);
  }

  return c.html(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Alenio API</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 520px; margin: 48px auto; padding: 0 20px; color: #0f172a; line-height: 1.5; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
    a { color: #4f46e5; font-weight: 600; }
  </style>
</head>
<body>
  <h1>Alenio API</h1>
  <p>This address is the <strong>backend</strong> (JSON API). There is no login screen here.</p>
  <p>Open the Alenio website:</p>
  <p><a href="${webLogin}">${webLogin}</a></p>
  <p style="color:#64748b;font-size:14px">Health: <a href="/health">/health</a></p>
</body>
</html>`);
});

/** If OAuth lands on the API host's /auth/callback, bounce to the real web app. */
app.get("/auth/callback", (c) => {
  const dest = new URL(`${webPublicBaseUrl()}/auth/callback`);
  const incoming = new URL(c.req.url);
  incoming.searchParams.forEach((value, key) =>
    dest.searchParams.set(key, value),
  );
  return c.redirect(dest.toString(), 302);
});

/** Explicit Better Auth → Prisma user sync (middleware already runs sync; this is for the mobile app right after sign-up / verify). */
app.post("/api/auth/sync-user", (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json(
      { ok: false, error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  }
  const debug = c.get("authDebug");
  return c.json({
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
    },
    matchedBy: debug?.matchedBy ?? null,
  });
});

// Email verified success page
app.get("/email-verified", (c) => {
  return c.html(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Email Verified – Alenio</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #EEF2FF; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { background: #fff; border-radius: 24px; box-shadow: 0 4px 32px rgba(67,97,238,0.12); max-width: 420px; width: 100%; overflow: hidden; }
    .header { background: linear-gradient(135deg, #4361EE, #7C3AED); padding: 40px 32px 32px; text-align: center; }
    .header img { width: 180px; height: auto; display: block; margin: 0 auto 12px; }
    .header p { color: rgba(255,255,255,0.8); font-size: 14px; font-weight: 600; letter-spacing: 0.3px; }
    .body { padding: 40px 32px 32px; text-align: center; }
    .icon { font-size: 56px; display: block; margin-bottom: 20px; }
    h1 { font-size: 24px; font-weight: 800; color: #1E293B; margin-bottom: 12px; }
    p { font-size: 15px; color: #64748B; line-height: 1.6; margin-bottom: 28px; }
    .badge { display: inline-flex; align-items: center; gap: 6px; background: #ECFDF5; color: #059669; font-size: 13px; font-weight: 600; border-radius: 100px; padding: 6px 14px; margin-bottom: 28px; }
    .footer { border-top: 1px solid #F1F5F9; padding: 20px 32px; text-align: center; }
    .footer img { height: 48px; width: auto; display: inline-block; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <img src="/static/alenio-logo-white.png" alt="Alenio" onerror="this.style.display='none'" />
      <p>Connect. Execute. Elevate.</p>
    </div>
    <div class="body">
      <span class="icon">✅</span>
      <h1>Email verified!</h1>
      <div class="badge">✓ Account activated</div>
      <p>Your email address has been verified. Open the Alenio app and sign in to get started.</p>
    </div>
    <div class="footer">
      <img src="/static/lotttech-logo.png" alt="Lott Technology Group" onerror="this.style.display='none'" />
    </div>
  </div>
</body>
</html>`);
});

// Password reset / invite deep-link redirect — email buttons use HTTPS (Gmail allows it),
// these routes convert to the app scheme so iOS/Android opens the app
import { env as appEnv } from "./env";
app.get("/reset-password", (c) => {
  const token = c.req.query("token");
  if (!token) return c.text("Missing token", 400);
  const deepLink = `${appEnv.APP_SCHEME}://reset-password?token=${encodeURIComponent(token)}`;
  return c.html(`<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta http-equiv="refresh" content="0;url=${deepLink}">
<title>Redirecting…</title></head>
<body style="font-family:sans-serif;text-align:center;padding:40px;">
<p>Opening Alenio…</p>
<p style="margin-top:16px;font-size:14px;color:#64748B;">
  <a href="${deepLink}" style="color:#4361EE;">Tap here if the app doesn't open</a>
</p>
</body></html>`);
});

// Team invite deep-link redirect for "Open in Alenio app" in invite emails
app.get("/open-invite", (c) => {
  const token = c.req.query("token")?.trim();
  if (!token) return c.text("Missing invite token", 400);
  const deepLink = `${appEnv.APP_SCHEME}://invite/${encodeURIComponent(token)}`;
  const webFallbackBase = (appEnv.WEB_PUBLIC_URL ?? appEnv.BACKEND_URL).replace(
    /\/$/,
    "",
  );
  const webFallback = `${webFallbackBase}/invite/${encodeURIComponent(token)}`;
  return c.html(`<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="refresh" content="0;url=${deepLink}">
<title>Opening invite…</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;padding:40px;background:#F8FAFC;color:#0F172A;">
<p style="font-size:16px;font-weight:600;">Opening your Alenio invite…</p>
<p style="margin-top:16px;font-size:14px;color:#64748B;">
  <a href="${deepLink}" style="color:#4361EE;font-weight:600;">Tap here if the app doesn't open</a>
</p>
<p style="margin-top:12px;font-size:13px;color:#94A3B8;">
  <a href="${webFallback}" style="color:#64748B;">Continue on web instead</a>
</p>
</body></html>`);
});

// Stripe Checkout return for ownership transfer card setup on mobile → app deep link
app.get("/open-ownership-transfer", (c) => {
  const teamId = c.req.query("teamId")?.trim() ?? "";
  const transferId = c.req.query("transferId")?.trim() ?? "";
  const billing = c.req.query("billing")?.trim() ?? "";
  const sessionId = c.req.query("session_id")?.trim() ?? "";
  if (!teamId || !transferId) return c.text("Missing transfer details", 400);

  const q = new URLSearchParams({ teamId, transferId });
  if (billing) q.set("billing", billing);
  if (sessionId) q.set("session_id", sessionId);

  const deepLink = `${appEnv.APP_SCHEME}://ownership-transfer?${q.toString()}`;
  const webFallbackBase = (appEnv.WEB_PUBLIC_URL ?? appEnv.BACKEND_URL).replace(
    /\/$/,
    "",
  );
  const webFallback = `${webFallbackBase}/ownership-transfer?${q.toString()}`;
  return c.html(`<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="refresh" content="0;url=${deepLink}">
<title>Returning to Alenio…</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;padding:40px;background:#F8FAFC;color:#0F172A;">
<p style="font-size:16px;font-weight:600;">Returning to the Alenio app…</p>
<p style="margin-top:16px;font-size:14px;color:#64748B;">
  <a href="${deepLink}" style="color:#4361EE;font-weight:600;">Tap here if the app doesn't open</a>
</p>
<p style="margin-top:12px;font-size:13px;color:#94A3B8;">
  <a href="${webFallback}" style="color:#64748B;">Continue on web instead</a>
</p>
</body></html>`);
});

// Static assets
app.get("/static/:filename", async (c) => {
  const { filename } = c.req.param();
  const path = `${import.meta.dir}/../static/${filename}`;
  const file = Bun.file(path);
  if (!(await file.exists())) return c.notFound();
  return new Response(file);
});

const MAX_ALERT_SOUND_BYTES = 5 * 1024 * 1024;
const ALERT_SOUND_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/aac",
  "audio/webm",
]);

type UploadPurpose =
  | "profile"
  | "profile_header"
  | "profile_gallery"
  | "team"
  | "go_alert_sound"
  | "discover"
  | "home_insight"
  | "feed_post"
  | "user_post"
  | "seneca_image"
  | "group_photo"
  | "space_photo"
  | "chat_media"
  | "task_attachment"
  | "generic";

function parseUploadPurpose(purposeRaw: string): UploadPurpose {
  if (
    purposeRaw === "profile" ||
    purposeRaw === "profile_header" ||
    purposeRaw === "profile_gallery" ||
    purposeRaw === "team" ||
    purposeRaw === "go_alert_sound" ||
    purposeRaw === "discover" ||
    purposeRaw === "home_insight" ||
    purposeRaw === "feed_post" ||
    purposeRaw === "user_post" ||
    purposeRaw === "seneca_image" ||
    purposeRaw === "group_photo" ||
    purposeRaw === "space_photo" ||
    purposeRaw === "chat_media" ||
    purposeRaw === "task_attachment"
  ) {
    return purposeRaw;
  }
  return "generic";
}

function isAllowedAlertSoundFile(file: File): boolean {
  const type = file.type.trim().toLowerCase();
  if (ALERT_SOUND_MIME_TYPES.has(type)) return true;
  return /\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name || "");
}

function fileFromBase64Json(payload: {
  data?: unknown;
  filename?: unknown;
  contentType?: unknown;
}): File | null {
  if (typeof payload.data !== "string" || !payload.data.trim()) return null;
  const type =
    String(payload.contentType ?? "image/jpeg").trim() || "image/jpeg";
  let bytes: Buffer;
  try {
    bytes = Buffer.from(payload.data, "base64");
  } catch {
    return null;
  }
  if (
    bytes.length === 0 ||
    bytes.length > maxUploadBytesForContentType(type)
  ) {
    return null;
  }
  const name = String(payload.filename ?? "photo.jpg").trim() || "photo.jpg";
  return new File([bytes], name, { type });
}

type UploadParseResult =
  | { ok: true; file: File; purpose: UploadPurpose; teamId: string }
  | { ok: false; status: 400 | 413; message: string; code: string };

type UploadContext = {
  req: {
    header: (name: string) => string | undefined;
    json: () => Promise<unknown>;
    parseBody: () => Promise<Record<string, string | File>>;
  };
};

function friendlyMultipartError(detail: string): string {
  if (/boundary|mime type|form data|multipart/i.test(detail)) {
    return "Upload format was not recognized. Please update the app and try again.";
  }
  return detail
    ? `Could not read upload. (${detail})`
    : "Could not read upload.";
}

async function parseJsonBase64Upload(
  c: UploadContext,
): Promise<UploadParseResult> {
  let json: {
    purpose?: string;
    teamId?: string;
    data?: string;
    filename?: string;
    contentType?: string;
  };
  try {
    json = (await c.req.json()) as typeof json;
  } catch {
    return {
      ok: false,
      status: 400,
      message: "Invalid photo upload. Try selecting the image again.",
      code: "VALIDATION_ERROR",
    };
  }

  const purposeRaw = String(json.purpose ?? "").trim();
  const teamIdRaw = String(json.teamId ?? "").trim();
  const file = fileFromBase64Json(json);
  if (!file) {
    const contentType =
      String(json.contentType ?? "image/jpeg").trim() || "image/jpeg";
    const maxBytes = maxUploadBytesForContentType(contentType);
    const tooLarge =
      typeof json.data === "string" &&
      Math.floor(json.data.length * 0.75) > maxBytes;
    return {
      ok: false,
      status: tooLarge ? 413 : 400,
      message: tooLarge
        ? uploadTooLargeMessage(contentType)
        : "Invalid image data. Try selecting the photo again.",
      code: tooLarge ? "PAYLOAD_TOO_LARGE" : "VALIDATION_ERROR",
    };
  }

  const purpose = parseUploadPurpose(purposeRaw);
  return { ok: true, file, purpose, teamId: teamIdRaw };
}

async function parseMultipartUpload(
  c: UploadContext,
): Promise<UploadParseResult> {
  let body: Record<string, string | File>;
  try {
    body = await c.req.parseBody();
  } catch (parseErr) {
    const detail =
      parseErr instanceof Error ? parseErr.message : "Invalid multipart body";
    return {
      ok: false,
      status: 400,
      message: friendlyMultipartError(detail),
      code: "VALIDATION_ERROR",
    };
  }

  const raw = body["file"];
  if (!(raw instanceof File)) {
    return {
      ok: false,
      status: 400,
      message: "No file provided",
      code: "VALIDATION_ERROR",
    };
  }
  if (raw.size === 0) {
    return {
      ok: false,
      status: 400,
      message: "Uploaded file is empty. Try selecting the photo again.",
      code: "VALIDATION_ERROR",
    };
  }
  const maxBytes = maxUploadBytesForContentType(raw.type);
  if (raw.size > maxBytes) {
    return {
      ok: false,
      status: 413,
      message: uploadTooLargeMessage(raw.type),
      code: "PAYLOAD_TOO_LARGE",
    };
  }

  const purposeRaw =
    body["purpose"] != null ? String(body["purpose"]).trim() : "";
  const teamIdRaw = body["teamId"] != null ? String(body["teamId"]).trim() : "";
  const purpose = parseUploadPurpose(purposeRaw);
  return { ok: true, file: raw, purpose, teamId: teamIdRaw };
}

async function resolveUploadFile(
  c: UploadContext,
  mode: "json" | "multipart" | "auto",
): Promise<UploadParseResult> {
  if (mode === "json") return parseJsonBase64Upload(c);
  if (mode === "multipart") return parseMultipartUpload(c);

  const contentType = (c.req.header("content-type") ?? "").toLowerCase();
  const uploadFormat = (c.req.header("x-alenio-upload") ?? "").toLowerCase();
  if (uploadFormat === "base64" || uploadFormat === "json") {
    return parseJsonBase64Upload(c);
  }
  if (contentType.includes("multipart/form-data")) {
    return parseMultipartUpload(c);
  }
  return parseJsonBase64Upload(c);
}

async function handleFileUpload(
  c: {
    get: (key: "user") => AppUser | null;
    json: (data: unknown, status?: number) => Response;
    req: UploadContext["req"];
  },
  mode: "json" | "multipart" | "auto",
) {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  if (!isFirebaseStorageConfigured()) {
    return c.json(
      {
        error: {
          message:
            "File storage is not configured yet. Add Firebase Storage env vars on backend.",
          code: "STORAGE_NOT_CONFIGURED",
        },
      },
      503,
    );
  }

  try {
    const resolved = await resolveUploadFile(c, mode);
    if (!resolved.ok) {
      return c.json(
        { error: { message: resolved.message, code: resolved.code } },
        resolved.status,
      );
    }
    const { file, purpose, teamId: teamIdRaw } = resolved;
    if (purpose === "team" && !teamIdRaw) {
      return c.json(
        {
          error: {
            message: "teamId is required for team photo uploads",
            code: "VALIDATION_ERROR",
          },
        },
        400,
      );
    }
    if (purpose === "go_alert_sound" && !teamIdRaw) {
      return c.json(
        {
          error: {
            message: "teamId is required for alert sound uploads",
            code: "VALIDATION_ERROR",
          },
        },
        400,
      );
    }
    if (purpose === "space_photo" && !teamIdRaw) {
      return c.json(
        {
          error: {
            message: "teamId is required for space photo uploads",
            code: "VALIDATION_ERROR",
          },
        },
        400,
      );
    }
    // Team photo is workspace identity — allowed on read-only plans for owners/leaders.
    // Alert sounds and space photos stay write-gated.
    if (
      (purpose === "go_alert_sound" || purpose === "space_photo") &&
      teamIdRaw
    ) {
      const guard = await assertWorkspaceCanWrite(teamIdRaw);
      if (!guard.ok) return c.json(workspaceReadOnlyError(guard.access), 403);
    }

    if (purpose === "go_alert_sound" && teamIdRaw) {
      const membership = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: user.id, teamId: teamIdRaw } },
      });
      if (!membership || !["owner", "team_leader"].includes(membership.role)) {
        return c.json(
          {
            error: {
              message:
                "Only workspace owners and team leaders can upload alert sounds",
              code: "FORBIDDEN",
            },
          },
          403,
        );
      }
      if (!isAllowedAlertSoundFile(file)) {
        return c.json(
          {
            error: {
              message: "Upload an MP3, WAV, OGG, or M4A audio file",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      if (file.size > MAX_ALERT_SOUND_BYTES) {
        return c.json(
          {
            error: {
              message: "Alert sound must be 5 MB or smaller",
              code: "PAYLOAD_TOO_LARGE",
            },
          },
          413,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "go_alert_sound",
        teamId: teamIdRaw,
      });
      return c.json({ data: uploaded });
    }

    if (purpose === "team" && teamIdRaw) {
      const membership = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: user.id, teamId: teamIdRaw } },
      });
      if (!membership || !["owner", "team_leader"].includes(membership.role)) {
        return c.json(
          {
            error: {
              message: "Only team owners can change the team photo",
              code: "FORBIDDEN",
            },
          },
          403,
        );
      }
      // The PATCH that saves this new URL retires the previous photo.
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "team",
        teamId: teamIdRaw,
      });
      return c.json({ data: uploaded });
    }

    if (purpose === "profile") {
      const row = await prisma.user.findUnique({
        where: { id: user.id },
        select: { image: true },
      });
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "profile",
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { image: uploaded.url },
      });
      await deleteReplacedStorageObject(row?.image, uploaded.url);
      return c.json({ data: uploaded });
    }

    // Discover / Home Insight / staff feed media lives under content/… so orphan
    // cleanup never mistakes it for leftover chat uploads. Staff with content.edit only.
    if (
      purpose === "discover" ||
      purpose === "home_insight" ||
      purpose === "feed_post"
    ) {
      const staffRow = await prisma.user.findUnique({
        where: { id: user.id },
        select: { accountType: true, staffRole: true },
      });
      const staffRole = effectiveStaffRole(staffRow);
      if (!staffRole || !roleHasAbility(staffRole, "content.edit")) {
        return c.json(
          {
            error: {
              message: "Only content editors can upload platform content media",
              code: "FORBIDDEN",
            },
          },
          403,
        );
      }
      if (!file.type.startsWith("image/")) {
        return c.json(
          {
            error: {
              message: "Upload an image file",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: purpose,
      });
      return c.json({ data: uploaded });
    }

    // Member Network / workspace posts — durable path outside orphan cleanup.
    if (purpose === "user_post") {
      const type = file.type.trim().toLowerCase();
      if (!type.startsWith("image/") && !type.startsWith("video/")) {
        return c.json(
          {
            error: {
              message: "Upload a photo or video",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "user_post",
      });
      return c.json({ data: uploaded });
    }

    if (purpose === "profile_header" || purpose === "profile_gallery") {
      if (!file.type.trim().toLowerCase().startsWith("image/")) {
        return c.json(
          {
            error: {
              message: "Upload a photo",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: purpose,
      });
      return c.json({ data: uploaded });
    }

    // Seneca chat attachments (images + PDFs) — durable outside orphan cleanup.
    if (purpose === "seneca_image") {
      const type = file.type.trim().toLowerCase();
      if (
        !type.startsWith("image/") &&
        type !== "application/pdf"
      ) {
        return c.json(
          {
            error: {
              message: "Upload a photo or PDF",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "seneca_image",
      });
      return c.json({ data: uploaded });
    }

    if (purpose === "group_photo") {
      if (!file.type.trim().toLowerCase().startsWith("image/")) {
        return c.json(
          {
            error: {
              message: "Upload a photo",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "group_photo",
      });
      return c.json({ data: uploaded });
    }

    if (purpose === "space_photo" && teamIdRaw) {
      const membership = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: user.id, teamId: teamIdRaw } },
      });
      if (!membership || !["owner", "team_leader"].includes(membership.role)) {
        return c.json(
          {
            error: {
              message: "Only owners and leaders can upload space photos",
              code: "FORBIDDEN",
            },
          },
          403,
        );
      }
      if (!file.type.trim().toLowerCase().startsWith("image/")) {
        return c.json(
          {
            error: {
              message: "Upload a photo",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "space_photo",
        teamId: teamIdRaw,
      });
      return c.json({ data: uploaded });
    }

    // Sent chat media — durable. Local drafts stay on-device until send.
    if (purpose === "chat_media") {
      const type = file.type.trim().toLowerCase();
      if (!type.startsWith("image/") && !type.startsWith("video/")) {
        return c.json(
          {
            error: {
              message: "Upload a photo or video",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "chat_media",
      });
      return c.json({ data: uploaded });
    }

    // Task attachments — durable while the task exists.
    if (purpose === "task_attachment") {
      const type = file.type.trim().toLowerCase();
      if (!type.startsWith("image/") && type !== "application/pdf") {
        return c.json(
          {
            error: {
              message: "Upload a photo or PDF",
              code: "VALIDATION_ERROR",
            },
          },
          400,
        );
      }
      const uploaded = await uploadFileToFirebaseStorage({
        userId: user.id,
        file,
        slot: "task_attachment",
      });
      return c.json({ data: uploaded });
    }

    const uploaded = await uploadFileToFirebaseStorage({
      userId: user.id,
      file,
    });
    return c.json({ data: uploaded });
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Upload failed";
    const message = /boundary|mime type|form data|multipart/i.test(raw)
      ? "Upload format was not recognized. Please update the app and try again."
      : raw;
    return c.json({ error: { message, code: "UPLOAD_ERROR" } }, 500);
  }
}

// Mobile app: JSON + base64 (never multipart)
app.post("/api/upload/json", async (c) => handleFileUpload(c, "json"));

// Web / browser: multipart form-data
app.post("/api/upload", async (c) => handleFileUpload(c, "auto"));

// Upload smoke test - verifies Firebase upload wiring end-to-end
app.post("/api/upload/smoke", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  if (!isFirebaseStorageConfigured()) {
    return c.json(
      {
        error: {
          message:
            "File storage is not configured yet. Add Firebase Storage env vars on backend.",
          code: "STORAGE_NOT_CONFIGURED",
        },
      },
      503,
    );
  }

  try {
    const content = `upload-smoke-test ${new Date().toISOString()} user=${user.id}`;
    const file = new File([content], "upload-smoke-test.txt", {
      type: "text/plain",
    });
    const uploaded = await uploadFileToFirebaseStorage({
      userId: user.id,
      file,
    });
    return c.json({
      data: {
        ok: true,
        provider: "firebase",
        uploaded,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Upload smoke test failed";
    return c.json(
      {
        error: {
          message,
          code: "UPLOAD_SMOKE_TEST_FAILED",
        },
      },
      500,
    );
  }
});

// Update account and public profile identity.
app.patch("/api/profile", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const body = await c.req.json();
  const {
    name,
    image,
    timezone,
    username,
    profileTitle,
    profileOrganization,
    profileWebsite,
    profileLocation,
    profileBio,
    profileHeaderImage,
    profileHeaderFocusX,
    profileHeaderFocusY,
  } = body;

  const publicProfileUpdate = validatePublicProfileUpdate({
    profileTitle,
    profileOrganization,
    profileWebsite,
    profileLocation,
    profileBio,
  });
  if (!publicProfileUpdate.ok) {
    return c.json(
      {
        error: {
          message: publicProfileUpdate.message,
          code: "INVALID_PROFILE",
        },
      },
      400,
    );
  }
  if (
    name !== undefined &&
    (typeof name !== "string" || !name.trim() || name.trim().length > 80)
  ) {
    return c.json(
      {
        error: {
          message: "Enter a display name of 80 characters or fewer.",
          code: "INVALID_PROFILE",
        },
      },
      400,
    );
  }

  let nextUsername: string | undefined;
  if (username !== undefined) {
    if (typeof username !== "string") {
      return c.json(
        { error: { message: "Enter a username.", code: "INVALID_USERNAME" } },
        400,
      );
    }
    const validation = validateUsername(username);
    if (!validation.ok) {
      return c.json(
        { error: { message: validation.message, code: "INVALID_USERNAME" } },
        400,
      );
    }

    const current = await prisma.user.findUnique({
      where: { id: user.id },
      select: { username: true, usernameUpdatedAt: true },
    });
    if (current?.username !== validation.username) {
      const cooldownDays = usernameCooldownRemainingDays(
        current?.usernameUpdatedAt,
      );
      if (cooldownDays > 0) {
        return c.json(
          {
            error: {
              message: `You can change your username again in ${cooldownDays} day${cooldownDays === 1 ? "" : "s"}.`,
              code: "USERNAME_COOLDOWN",
            },
          },
          429,
        );
      }
      nextUsername = validation.username;
    }
  }

  if (image !== undefined) {
    const current = await prisma.user.findUnique({
      where: { id: user.id },
      select: { image: true },
    });
    await deleteReplacedStorageObject(current?.image, image);
  }

  let nextHeaderImage: string | null | undefined;
  let nextHeaderFocus:
    | { x: number | null; y: number | null }
    | undefined;
  if (profileHeaderImage !== undefined) {
    const headerImage = normalizeProfileHeaderImage(profileHeaderImage);
    if (!headerImage.ok) {
      return c.json(
        { error: { message: headerImage.message, code: "INVALID_PROFILE" } },
        400,
      );
    }
    const current = await prisma.user.findUnique({
      where: { id: user.id },
      select: { profileHeaderImage: true },
    });
    await deleteReplacedStorageObject(
      current?.profileHeaderImage,
      headerImage.url,
    );
    nextHeaderImage = headerImage.url;
    if (headerImage.url === null) {
      nextHeaderFocus = { x: null, y: null };
    } else if (
      profileHeaderFocusX !== undefined ||
      profileHeaderFocusY !== undefined
    ) {
      const focus = normalizeProfileHeaderFocus(
        profileHeaderFocusX ?? 0.5,
        profileHeaderFocusY ?? 0.5,
      );
      if (!focus.ok) {
        return c.json(
          { error: { message: focus.message, code: "INVALID_PROFILE" } },
          400,
        );
      }
      nextHeaderFocus = { x: focus.x, y: focus.y };
    } else {
      nextHeaderFocus = { x: 0.5, y: 0.5 };
    }
  } else if (
    profileHeaderFocusX !== undefined ||
    profileHeaderFocusY !== undefined
  ) {
    const focus = normalizeProfileHeaderFocus(
      profileHeaderFocusX ?? null,
      profileHeaderFocusY ?? null,
    );
    if (!focus.ok) {
      return c.json(
        { error: { message: focus.message, code: "INVALID_PROFILE" } },
        400,
      );
    }
    nextHeaderFocus = { x: focus.x, y: focus.y };
  }

  const profileSelect = {
    id: true,
    name: true,
    email: true,
    image: true,
    timezone: true,
    username: true,
    usernameAutoGenerated: true,
    profileTitle: true,
    profileOrganization: true,
    profileWebsite: true,
    profileLocation: true,
    profileBio: true,
    profileHeaderImage: true,
    profileHeaderFocusX: true,
    profileHeaderFocusY: true,
  } as const;

  try {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(image !== undefined ? { image } : {}),
        ...publicProfileUpdate.data,
        ...(timezone !== undefined
          ? {
              timezone:
                typeof timezone === "string" && isValidTimeZone(timezone)
                  ? timezone
                  : null,
            }
          : {}),
        ...(nextUsername
          ? {
              username: nextUsername,
              usernameAutoGenerated: false,
              usernameUpdatedAt: new Date(),
            }
          : {}),
        ...(nextHeaderImage !== undefined
          ? { profileHeaderImage: nextHeaderImage }
          : {}),
        ...(nextHeaderFocus !== undefined
          ? {
              profileHeaderFocusX: nextHeaderFocus.x,
              profileHeaderFocusY: nextHeaderFocus.y,
            }
          : {}),
      },
      select: profileSelect,
    });
    return c.json({ data: updated });
  } catch (err) {
    if (nextUsername && isUniqueConstraintError(err)) {
      return c.json(
        {
          error: { message: "That username is taken.", code: "USERNAME_TAKEN" },
        },
        409,
      );
    }
    throw err;
  }
});

/** Public profile gallery cap, enforced here and mirrored in the mobile UI. */
const PROFILE_PHOTO_LIMIT = 5;

const profilePhotoSelect = {
  id: true,
  url: true,
  width: true,
  height: true,
} as const;

app.get("/api/profile/photos", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const photos = await prisma.userProfilePhoto.findMany({
    where: { userId: user.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: profilePhotoSelect,
  });
  return c.json({ data: photos });
});

app.post("/api/profile/photos", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const body = await c.req.json().catch(() => null);
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (!url) {
    return c.json(
      { error: { message: "Photo URL is required.", code: "VALIDATION_ERROR" } },
      400,
    );
  }
  // The client uploads through /api/upload/json first, so a photo must point at
  // an object this account owns — never an arbitrary URL someone pasted in.
  // Prefer durable profile-photos/, but still accept legacy users/.../uploads/.
  const object = parseOwnedStorageObjectFromUrl(url);
  const ownedPath = object?.objectPath ?? "";
  const isOwnedGalleryPath =
    ownedPath.startsWith(`users/${user.id}/profile-photos/`) ||
    ownedPath.startsWith(`users/${user.id}/uploads/`);
  if (!isOwnedGalleryPath) {
    return c.json(
      {
        error: {
          message: "Upload the photo before adding it.",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const existing = await prisma.userProfilePhoto.findMany({
    where: { userId: user.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { position: true },
  });
  if (existing.length >= PROFILE_PHOTO_LIMIT) {
    return c.json(
      {
        error: {
          message: `You can show up to ${PROFILE_PHOTO_LIMIT} photos. Remove one first.`,
          code: "PHOTO_LIMIT",
        },
      },
      400,
    );
  }

  const toInt = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0
      ? Math.round(value)
      : null;

  await prisma.userProfilePhoto.create({
    data: {
      userId: user.id,
      url,
      width: toInt(body?.width),
      height: toInt(body?.height),
      position: (existing.at(-1)?.position ?? -1) + 1,
    },
  });

  const photos = await prisma.userProfilePhoto.findMany({
    where: { userId: user.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: profilePhotoSelect,
  });
  return c.json({ data: photos });
});

app.delete("/api/profile/photos/:photoId", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const { photoId } = c.req.param();
  const photo = await prisma.userProfilePhoto.findUnique({
    where: { id: photoId },
    select: { id: true, userId: true, url: true },
  });
  if (!photo || photo.userId !== user.id) {
    return c.json(
      { error: { message: "Photo not found", code: "NOT_FOUND" } },
      404,
    );
  }

  await prisma.userProfilePhoto.delete({ where: { id: photo.id } });
  await deleteStorageObjectByUrlIfOwned(photo.url);

  const photos = await prisma.userProfilePhoto.findMany({
    where: { userId: user.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: profilePhotoSelect,
  });
  return c.json({ data: photos });
});

app.post("/api/profile/email-change/request", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const body = await c.req.json().catch(() => ({}));
  const newEmail = normalizeEmailInput(body.newEmail);
  if (!newEmail) {
    return c.json(
      {
        error: {
          message: "Enter a valid email address.",
          code: "INVALID_EMAIL",
        },
      },
      400,
    );
  }

  const fullUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { email: true },
  });
  if (!fullUser)
    return c.json(
      { error: { message: "User not found", code: "NOT_FOUND" } },
      404,
    );

  try {
    await requestEmailChange(user.id, fullUser.email, newEmail);
    return c.json({ data: { ok: true, email: newEmail } });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not send verification code.";
    return c.json(
      { error: { message, code: "EMAIL_CHANGE_REQUEST_FAILED" } },
      400,
    );
  }
});

app.post("/api/profile/email-change/confirm", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const body = await c.req.json().catch(() => ({}));
  const newEmail = normalizeEmailInput(body.newEmail);
  const otp = typeof body.otp === "string" ? body.otp.replace(/\D/g, "") : "";
  if (!newEmail) {
    return c.json(
      {
        error: {
          message: "Enter a valid email address.",
          code: "INVALID_EMAIL",
        },
      },
      400,
    );
  }
  if (otp.length < 6) {
    return c.json(
      {
        error: {
          message: "Enter the full verification code.",
          code: "INVALID_OTP",
        },
      },
      400,
    );
  }

  const fullUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { email: true },
  });
  if (!fullUser)
    return c.json(
      { error: { message: "User not found", code: "NOT_FOUND" } },
      404,
    );

  try {
    const updated = await confirmEmailChange(
      user.id,
      fullUser.email,
      newEmail,
      otp,
    );
    return c.json({ data: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not update email.";
    return c.json(
      { error: { message, code: "EMAIL_CHANGE_CONFIRM_FAILED" } },
      400,
    );
  }
});

// Get current user profile with admin flag
app.get("/api/me", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  }
  const fullUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      isAdmin: true,
      accountType: true,
      staffRole: true,
      timezone: true,
      username: true,
      usernameAutoGenerated: true,
      usernameUpdatedAt: true,
      profileTitle: true,
      profileOrganization: true,
      profileWebsite: true,
      profileLocation: true,
      profileBio: true,
      profileHeaderImage: true,
      profileHeaderFocusX: true,
      profileHeaderFocusY: true,
      getStartedCompletedAt: true,
      emailVerified: true,
      createdAt: true,
      _count: { select: { teamMembers: true } },
    },
  });
  if (!fullUser) return c.json({ data: null });
  const { _count, ...profile } = fullUser;
  const trial = await getWorkspaceTrialEligibility(fullUser.id, fullUser.email);
  return c.json({
    data: {
      ...profile,
      ...trial,
      isWorkplaceConnected: _count.teamMembers > 0,
      isAdmin: fullUser.accountType === "platform_admin",
      ...staffAccessFields(fullUser),
    },
  });
});

app.post("/api/me/get-started-completion", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  }

  const existing = await prisma.user.findUnique({
    where: { id: user.id },
    select: { getStartedCompletedAt: true },
  });
  if (!existing) {
    return c.json(
      { error: { message: "User not found", code: "NOT_FOUND" } },
      404,
    );
  }

  const getStartedCompletedAt = existing.getStartedCompletedAt ?? new Date();
  if (!existing.getStartedCompletedAt) {
    await prisma.user.update({
      where: { id: user.id },
      data: { getStartedCompletedAt },
      select: { id: true },
    });
  }

  const response: GetStartedCompletionResponse = {
    data: { getStartedCompletedAt: getStartedCompletedAt.toISOString() },
  };
  return c.json(response);
});

// Debug: confirm auth session + app user row + active database target (non-production only)
app.get("/api/me/debug", async (c) => {
  if ((env.NODE_ENV ?? "").toLowerCase() === "production") {
    return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);
  }
  const user = c.get("user");
  const session = c.get("session");
  const authDebug = c.get("authDebug");
  if (!user || !session) {
    return c.json(
      {
        error: { message: "Unauthorized", code: "UNAUTHORIZED" },
        data: {
          authenticated: false,
          database: getDatabasePublicSummary(),
          buildMarker: BACKEND_BUILD_MARKER,
          authUserFound: authDebug?.authUserFound ?? false,
          appUserFound: false,
          matchedBy: authDebug?.matchedBy ?? "none",
          authUserId: authDebug?.authUserId ?? null,
          finalAuthenticatedUserId: null,
        },
      },
      401,
    );
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      name: true,
      image: true,
      emailVerified: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return c.json({
    data: {
      authenticated: true,
      database: getDatabasePublicSummary(),
      buildMarker: BACKEND_BUILD_MARKER,
      authUserId: user.id,
      authUserFound: authDebug?.authUserFound ?? true,
      appUserFound: !!dbUser,
      matchedBy: authDebug?.matchedBy ?? "auth_user_id",
      authProviderUserId: authDebug?.authUserId ?? user.id,
      authProviderEmail: authDebug?.authEmail ?? user.email ?? null,
      finalAuthenticatedUserId: authDebug?.finalAuthenticatedUserId ?? user.id,
      appUser: dbUser,
      sessionExpiresAt: session.expiresAt ?? null,
    },
  });
});

// Save push token (legacy endpoint — kept for older clients)
app.post("/api/push-token", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  const body = await c.req
    .json()
    .catch(() => ({}) as { token?: unknown; pushToken?: unknown });
  const raw = body.pushToken ?? body.token;
  if (raw !== null && raw !== undefined && typeof raw !== "string") {
    return c.json({ error: { message: "Token must be string or null" } }, 400);
  }
  const cleaned = typeof raw === "string" ? raw.trim() : null;
  const next = cleaned && cleaned.length ? cleaned : null;
  try {
    if (next) {
      await prisma.user.updateMany({
        where: { pushToken: next, NOT: { id: user.id } },
        data: { pushToken: null },
      });
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { pushToken: next },
      select: { pushToken: true },
    });
    console.log(
      `[push-token-legacy] saved user=${user.id} hasToken=${!!updated.pushToken}`,
    );
    return c.json({ data: { ok: true, hasToken: !!updated.pushToken } });
  } catch (err) {
    console.error(`[push-token-legacy] failed user=${user.id}:`, err);
    return c.json(
      {
        error: {
          message: "Failed to save push token",
          code: "PUSH_TOKEN_SAVE_FAILED",
        },
      },
      500,
    );
  }
});
// Test push notification (sends a real push to the current user's device)
app.post("/api/push-test", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: { pushToken: true },
  });
  const token = record?.pushToken;
  if (!token) return c.json({ data: { ok: false, error: "no_token" } });
  try {
    await sendPushNotificationsStrict([
      {
        token,
        title: "Push Test",
        body: "Your push notifications are working!",
      },
    ]);
    return c.json({
      data: { ok: true, token: token.substring(0, 30) + "..." },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ data: { ok: false, error: msg } });
  }
});

// Get notification preferences (alert categories + tone). Does not modify push tokens.
app.get("/api/notification-preferences", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const adminRow = await prisma.user.findUnique({
    where: { id: user.id },
    select: { accountType: true },
  });
  const isAdmin = adminRow?.accountType === "platform_admin";

  let prefs: {
    isAdmin: boolean;
    notifMessages: boolean;
    notifTaskAssigned: boolean;
    notifTaskDue: boolean;
    notifMeetings: boolean;
    notifProductUpdates: boolean;
    notifAdminUsers: boolean;
    notifAdminWorkspaces: boolean;
    notifAdminBilling: boolean;
    notifTone: string;
    pushToken: string | null;
  } | null = null;

  try {
    prefs = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        isAdmin: true,
        notifMessages: true,
        notifTaskAssigned: true,
        notifTaskDue: true,
        notifMeetings: true,
        notifProductUpdates: true,
        notifAdminUsers: true,
        notifAdminWorkspaces: true,
        notifAdminBilling: true,
        notifTone: true,
        pushToken: true,
      },
    });
  } catch (err) {
    console.error("[notification-preferences] preference select failed:", err);
  }

  const notifToneRaw = prefs?.notifTone;
  const notifTone =
    notifToneRaw === "synth" || !notifToneRaw ? "default" : notifToneRaw;

  return c.json({
    data: {
      isAdmin,
      notifMessages: prefs?.notifMessages ?? true,
      notifTaskAssigned: prefs?.notifTaskAssigned ?? true,
      notifTaskDue: prefs?.notifTaskDue ?? true,
      notifMeetings: prefs?.notifMeetings ?? true,
      notifProductUpdates: prefs?.notifProductUpdates ?? true,
      notifTone,
      hasToken: !!prefs?.pushToken,
      ...(isAdmin
        ? {
            notifAdminUsers: prefs?.notifAdminUsers ?? true,
            notifAdminWorkspaces: prefs?.notifAdminWorkspaces ?? true,
            notifAdminBilling: prefs?.notifAdminBilling ?? true,
          }
        : {}),
    },
  });
});

// The app reports a tap on a campaign notification, for the admin open rate.
app.post("/api/push-campaigns/:id/open", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  const found = await recordPushCampaignOpen(c.req.param("id"), user.id);
  if (!found) return c.json({ error: { message: "Not found", code: "NOT_FOUND" } }, 404);
  return c.json({ data: { ok: true } });
});

// Update notification preferences
app.patch("/api/notification-preferences", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );
  const body = await c.req.json();
  const {
    notifMessages,
    notifTaskAssigned,
    notifTaskDue,
    notifMeetings,
    notifProductUpdates,
    notifAdminUsers,
    notifAdminWorkspaces,
    notifAdminBilling,
    notifTone,
  } = body;

  const allowedTones = new Set(["default", "bell", "chime", "alert", "silent"]);
  let nextTone: string | undefined;
  if (notifTone !== undefined) {
    const normalized = String(notifTone).trim().toLowerCase();
    if (!allowedTones.has(normalized)) {
      return c.json(
        { error: { message: "Invalid alert tone", code: "INVALID" } },
        400,
      );
    }
    nextTone = normalized;
  }

  const me = await prisma.user.findUnique({
    where: { id: user.id },
    select: { accountType: true },
  });
  const isAdmin = me?.accountType === "platform_admin";

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(notifMessages !== undefined ? { notifMessages } : {}),
      ...(notifTaskAssigned !== undefined ? { notifTaskAssigned } : {}),
      ...(notifTaskDue !== undefined ? { notifTaskDue } : {}),
      ...(notifMeetings !== undefined ? { notifMeetings } : {}),
      ...(typeof notifProductUpdates === "boolean" ? { notifProductUpdates } : {}),
      ...(nextTone !== undefined ? { notifTone: nextTone } : {}),
      ...(isAdmin && notifAdminUsers !== undefined ? { notifAdminUsers } : {}),
      ...(isAdmin && notifAdminWorkspaces !== undefined
        ? { notifAdminWorkspaces }
        : {}),
      ...(isAdmin && notifAdminBilling !== undefined
        ? { notifAdminBilling }
        : {}),
    },
    select: {
      isAdmin: true,
      notifMessages: true,
      notifTaskAssigned: true,
      notifTaskDue: true,
      notifMeetings: true,
      notifProductUpdates: true,
      notifAdminUsers: true,
      notifAdminWorkspaces: true,
      notifAdminBilling: true,
      notifTone: true,
    },
  });
  const responseTone =
    updated.notifTone === "synth" || !updated.notifTone
      ? "default"
      : updated.notifTone;
  return c.json({
    data: {
      isAdmin,
      notifMessages: updated.notifMessages,
      notifTaskAssigned: updated.notifTaskAssigned,
      notifTaskDue: updated.notifTaskDue,
      notifMeetings: updated.notifMeetings,
      notifProductUpdates: updated.notifProductUpdates,
      notifTone: responseTone,
      ...(isAdmin
        ? {
            notifAdminUsers: updated.notifAdminUsers,
            notifAdminWorkspaces: updated.notifAdminWorkspaces,
            notifAdminBilling: updated.notifAdminBilling,
          }
        : {}),
    },
  });
});

app.get("/api/privacy-settings", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      messagePrivacy: true,
      discoverableByEmail: true,
      showActiveStatus: true,
    },
  });

  return c.json({
    data: {
      messagePrivacy: isMessagePrivacy(row?.messagePrivacy)
        ? row.messagePrivacy
        : DEFAULT_MESSAGE_PRIVACY,
      discoverableByEmail: row?.discoverableByEmail ?? true,
      showActiveStatus: row?.showActiveStatus ?? true,
    },
  });
});

app.patch("/api/privacy-settings", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const body = await c.req.json();
  const { messagePrivacy, discoverableByEmail, showActiveStatus } = body;

  if (messagePrivacy !== undefined && !isMessagePrivacy(messagePrivacy)) {
    return c.json(
      {
        error: {
          message: "Unsupported messaging privacy option.",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }
  if (
    discoverableByEmail !== undefined &&
    typeof discoverableByEmail !== "boolean"
  ) {
    return c.json(
      {
        error: {
          message: "discoverableByEmail must be a boolean.",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }
  if (showActiveStatus !== undefined && typeof showActiveStatus !== "boolean") {
    return c.json(
      {
        error: {
          message: "showActiveStatus must be a boolean.",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(messagePrivacy !== undefined ? { messagePrivacy } : {}),
      ...(discoverableByEmail !== undefined ? { discoverableByEmail } : {}),
      ...(showActiveStatus !== undefined ? { showActiveStatus } : {}),
    },
    select: {
      messagePrivacy: true,
      discoverableByEmail: true,
      showActiveStatus: true,
    },
  });

  return c.json({ data: updated });
});

app.get("/api/users/username-available", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const validation = validateUsername(c.req.query("username") ?? "");
  if (!validation.ok) {
    return c.json({
      data: {
        available: false,
        username: null,
        reason: validation.reason,
        message: validation.message,
      },
    });
  }

  const existing = await prisma.user.findUnique({
    where: { username: validation.username },
    select: { id: true },
  });
  const available = !existing || existing.id === user.id;

  return c.json({
    data: {
      available,
      username: validation.username,
      reason: available ? null : "taken",
      message: available ? null : "That username is taken.",
    },
  });
});

app.get("/api/users/search", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const q = c.req.query("q")?.trim() ?? "";
  const scope = c.req.query("scope");
  const requestedTeamId = c.req.query("teamId")?.trim() ?? "";
  if (scope && scope !== "workspaces") {
    return c.json(
      { error: { message: "Invalid search scope.", code: "VALIDATION_ERROR" } },
      400,
    );
  }
  const isWorkspaceScope = scope === "workspaces";
  if (requestedTeamId && !isWorkspaceScope) {
    return c.json(
      {
        error: {
          message: "A workspace filter requires workspace scope.",
          code: "VALIDATION_ERROR",
        },
      },
      400,
    );
  }
  if (!isWorkspaceScope && !q) return c.json({ data: [] });

  // A leading @ is how people type a handle; strip it before matching.
  const handleQuery = q.replace(/^@/, "").toLowerCase();
  // Email is a lookup key only on an exact address, and only for people who opted in.
  const exactEmail =
    q.includes("@") && !q.startsWith("@") ? q.toLowerCase() : null;

  const [blocks, myTeams] = await Promise.all([
    prisma.userBlock.findMany({
      where: { OR: [{ blockerId: user.id }, { blockedId: user.id }] },
      select: { blockerId: true, blockedId: true },
    }),
    prisma.teamMember.findMany({
      where: { userId: user.id },
      select: { teamId: true },
    }),
  ]);
  const blockedIds = Array.from(
    new Set(
      blocks
        .flatMap((row) => [row.blockerId, row.blockedId])
        .filter((id) => id !== user.id),
    ),
  );
  const myTeamIds = myTeams.map((row) => row.teamId);
  if (requestedTeamId && !myTeamIds.includes(requestedTeamId)) {
    return c.json(
      {
        error: { message: "Workspace membership required.", code: "FORBIDDEN" },
      },
      403,
    );
  }
  const searchTeamIds = requestedTeamId ? [requestedTeamId] : myTeamIds;
  const textMatch = {
    OR: [
      { name: { contains: q, mode: "insensitive" as const } },
      { username: { contains: handleQuery } },
      ...(exactEmail ? [{ email: exactEmail, discoverableByEmail: true }] : []),
    ],
  };

  const users = await prisma.user.findMany({
    where: {
      AND: [
        { id: { not: user.id } },
        ...(blockedIds.length > 0 ? [{ id: { notIn: blockedIds } }] : []),
        ...(isWorkspaceScope
          ? [{ teamMembers: { some: { teamId: { in: searchTeamIds } } } }]
          : []),
        ...(q ? [textMatch] : []),
      ],
    },
    select: {
      id: true,
      name: true,
      username: true,
      image: true,
      messagePrivacy: true,
      _count: { select: { teamMembers: true } },
      teamMembers: {
        where: { teamId: { in: searchTeamIds } },
        select: { team: { select: { id: true, name: true } } },
        take: 1,
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: isWorkspaceScope ? undefined : 20,
  });

  // Resolved inline so the client never has to fan out one status request per row.
  const candidateIds = users.map((row) => row.id);
  const [connections, sharedConversationParticipants] = await Promise.all([
    prisma.connection.findMany({
      where: {
        pairKey: {
          in: candidateIds.map((id) => buildConnectionPairKey(user.id, id)),
        },
      },
      select: {
        pairKey: true,
        requesterId: true,
        recipientId: true,
        status: true,
      },
    }),
    prisma.conversationParticipant.findMany({
      where: {
        userId: { in: candidateIds },
        conversation: {
          isGroup: true,
          participants: { some: { userId: user.id } },
        },
      },
      select: { userId: true },
      distinct: ["userId"],
    }),
  ]);
  const byPairKey = new Map(connections.map((row) => [row.pairKey, row]));
  const sharedConversationUserIds = new Set(
    sharedConversationParticipants.map((row) => row.userId),
  );

  return c.json({
    data: users.map((row) => {
      const connection = byPairKey.get(buildConnectionPairKey(user.id, row.id));
      const permission = evaluateUserSearchMessagePermission({
        recipientPrivacy: row.messagePrivacy,
        connected: connection?.status === "accepted",
        reconnectRequired: connection?.status === "reconnect_required",
        sharedWorkspace: row.teamMembers.length > 0,
        sharedConversation: sharedConversationUserIds.has(row.id),
      });
      return {
        id: row.id,
        name: row.name,
        username: row.username,
        image: row.image,
        isWorkplaceConnected: row._count.teamMembers > 0,
        sharedWorkspaceName: row.teamMembers[0]?.team.name ?? null,
        connectionStatus: describeConnectionStatus(user.id, connection),
        canMessage: permission.allowed,
        messagePermissionReason: permission.reason,
      };
    }),
  });
});

app.get("/api/user/deletion-readiness", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  const readiness = await getAccountDeletionReadiness(user.id);
  return c.json({ data: readiness });
});

app.delete("/api/user", async (c) => {
  const user = c.get("user");
  if (!user)
    return c.json(
      { error: { message: "Unauthorized", code: "UNAUTHORIZED" } },
      401,
    );

  try {
    await assertAccountDeletionAllowed(user.id);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Account cannot be deleted yet.";
    return c.json({ error: { message, code: "DELETION_BLOCKED" } }, 409);
  }

  const body = await c.req.json();
  const { password } = body;

  if (!password || typeof password !== "string") {
    return c.json(
      { error: { message: "Password required", code: "VALIDATION_ERROR" } },
      400,
    );
  }

  // Verify password using Better Auth's own sign-in (handles its custom hash format)
  const fullUser = await prisma.user.findUnique({ where: { id: user.id } });
  if (!fullUser)
    return c.json(
      { error: { message: "User not found", code: "NOT_FOUND" } },
      404,
    );

  try {
    const verified = await verifyEmailPassword(fullUser.email, password);
    if (!verified) throw new Error("Sign-in failed");
  } catch {
    return c.json(
      { error: { message: "Incorrect password", code: "INVALID_PASSWORD" } },
      401,
    );
  }

  try {
    await deleteAppUserCompletely(user.id);
  } catch (err) {
    console.error("[delete-account] failed for user", user.id, err);
    return c.json(
      {
        error: {
          message: "Could not delete account. Try again or contact support.",
          code: "DELETE_FAILED",
        },
      },
      500,
    );
  }

  return c.json({ data: { deleted: true } });
});

// Routes
app.route("/api/calendar-connections", calendarConnectionsRouter);
app.route("/api/sample", sampleRouter);
app.route("/api/users", usersRouter);
app.route("/api/check-in-template-library", checkInTemplateLibraryRouter);
app.route("/api/teams/:teamId/members/me", goLeaderPinRouter);
app.route("/api/teams/:teamId/one-on-one-templates", oneOnOneTemplatesRouter);
app.route("/api/teams/:teamId/walks", walksRouter);
app.route("/api/teams/:teamId/forms", formsRouter);
app.route("/api/teams/:teamId/members", oneOnOneMeetingsRouter);
app.route("/api/teams/:teamId/members", checkInRecordingsRouter);
app.route("/api/teams/:teamId/members", developmentGoalsRouter);
app.route("/api/teams/:teamId/members", memberNextActionRouter);
app.route("/api/teams/:teamId/members", senecaRouter);
app.route("/api/teams/:teamId/seneca", senecaTeamRouter);
app.route("/api/seneca", senecaUnifiedRouter as any);
app.route("/api/seneca/conversations", senecaConversationsRouter as any);
app.route("/api/teams/:teamId/seneca/focus", senecaFocusRouter);
app.route("/api/teams/:teamId/seneca-studio", senecaStudioRouter as any);
app.route("/api/teams/:teamId/tasks", tasksRouter);
app.route("/api/teams/:teamId/health-history", teamHealthHistoryRouter);
app.route("/api/teams/:teamId/weather", teamWeatherRouter);
app.route("/api/teams/:teamId/stars", teamMomentumRouter);
app.route("/api/teams/:teamId/momentum", teamMomentumRouter);
app.route("/api/teams/:teamId/messages", messagesRouter);
app.route("/api/teams/:teamId/templates", templatesRouter);
app.route("/api/teams/:teamId/subscription", subscriptionRouter);
app.route("/api/billing", mobileBillingRouter);
app.route("/api/teams", teamsRouter);
app.route("/api/workspace-checkouts", workspaceCheckoutsRouter);
app.route("/api/public/checklist-hubs", publicChecklistHubsRouter);
app.route("/api/public/go", publicGoLinkRouter);
app.route("/api/public/go/walks", publicGoWalksRouter);
app.route("/api/team-invites", teamInvitesPublicRouter);
app.route("/api/enterprise-invites", enterpriseInvitesPublicRouter);
app.route("/api/tasks/mine", myTasksRouter);
app.route("/api/dms", dmsRouter);
app.route("/api/connections", connectionsRouter);
app.route("/api/presence", presenceRouter);
app.route("/api/join-requests", joinRequestsRouter);
app.route("/api/ownership-transfers", ownershipTransfersRouter);
app.route("/api/teams", calendarRouter);
app.route("/api/teams", activityRouter);
app.route("/api/activity", userActivityRouter);
app.route("/api/network-updates", networkUpdatesRouter);
app.route("/api/feed", feedRouter);
app.route("/api/organizations", organizationsRouter);
app.route("/api/organizations", orgGoRouter);
app.route("/api/sso", ssoPublicRouter);
app.route("/scim/v2", scimRouter);
app.route("/api/teams", topicsRouter);
app.route("/api/teams", pollsRouter);
app.route("/api/og-preview", ogPreviewRouter);
app.route("/api/stock-photos", stockPhotosRouter);
app.route("/api/feedback", feedbackRouter);
app.route("/api/video", videoRouter);
app.route("/admin", adminRouter);
app.route("/api/admin/seneca-studio", adminSenecaStudioRouter as any);
app.route("/api/admin/discover", adminDiscoverRouter);
app.route("/api/admin/home-insights", adminHomeInsightsRouter);
app.route("/api/admin/home-workspace", adminHomeWorkspaceRouter);
app.route("/api/admin/feed-posts", adminFeedPostsRouter);
app.route("/api/admin/notifications", adminNotificationsRouter);
app.route("/api/admin/featured-content", adminFeaturedContentRouter);
app.route("/api/admin/pricing", adminPricingRouter);
app.route("/api/public/plans", publicPlansRouter);
app.route("/api/discover", discoverRouter);
app.route("/api/home-insights", homeInsightsRouter);
app.route("/api/home-workspace", homeWorkspaceRouter);
app.route("/api/admin", adminApiRouter);
app.route("/api/admin-mobile", adminApiRouter);
app.route("/web", webRouter);

// ── Auto-cleanup job ────────────────────────────────────────────
// Deletes old calendar events / completed tasks, and purges orphan chat uploads.
let lastOrphanUploadCleanupAt = 0;
const ORPHAN_UPLOAD_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

async function runCleanup() {
  const eventsCutoff = new Date();
  eventsCutoff.setDate(eventsCutoff.getDate() - 45);
  const completedTasksCutoff = new Date();
  completedTasksCutoff.setMonth(completedTasksCutoff.getMonth() - 7);

  try {
    const expiredTrials = await expireEndedWorkspaceTrials();
    if (expiredTrials > 0) {
      console.log(`[cleanup] Expired ${expiredTrials} workspace trial(s)`);
    }
  } catch (err) {
    console.error("[cleanup] Workspace trial expiry failed:", err);
  }

  try {
    const expiredCheckouts = await expirePendingWorkspaceCheckouts();
    if (expiredCheckouts > 0) {
      console.log(`[cleanup] Expired ${expiredCheckouts} pending workspace checkout(s)`);
    }
  } catch (err) {
    console.error("[cleanup] Pending workspace checkout expiry failed:", err);
  }

  try {
    const recordings = await sweepStalledRecordings();
    if (
      recordings.retriedSegments > 0 ||
      recordings.finishedRecordings > 0 ||
      recordings.purgedRecordings > 0
    ) {
      console.log(
        `[cleanup] Check-in recordings retried=${recordings.retriedSegments} finished=${recordings.finishedRecordings} purged=${recordings.purgedRecordings}`,
      );
    }
  } catch (err) {
    console.error("[cleanup] Check-in recording sweep failed:", err);
  }

  try {
    // Seven-day audio retention. Anything missed here is caught by the bucket
    // lifecycle rule a few days later.
    const audio = await sweepExpiredRecordingAudio();
    if (audio.deletedRecordings > 0 || audio.failedRecordings > 0) {
      console.log(
        `[cleanup] Check-in audio deleted=${audio.deletedRecordings} failed=${audio.failedRecordings}`,
      );
    }
  } catch (err) {
    console.error("[cleanup] Check-in audio retention sweep failed:", err);
  }

  try {
    const conversations = await cleanupExpiredSenecaConversations();
    if (conversations.selected > 0) {
      console.log(
        `[cleanup] Seneca conversations selected=${conversations.selected} deleted=${conversations.deleted} failed=${conversations.failed}`,
      );
    }
  } catch (err) {
    console.error("[cleanup] Seneca conversation retention failed:", err);
  }

  try {
    // Delete calendar events whose start date is older than 45 days.
    const deletedEvents = await prisma.calendarEvent.deleteMany({
      where: { startDate: { lt: eventsCutoff } },
    });

    // Collect attachments before wiping old completed tasks so storage can be cleaned.
    const oldCompletedTasks = await prisma.task.findMany({
      where: {
        status: "done",
        completedAt: { not: null, lt: completedTasksCutoff },
      },
      select: { attachmentUrl: true, attachments: true },
    });

    // Delete only completed tasks older than 7 months.
    // This keeps active/in-progress tasks intact and preserves short-term history.
    const deletedTasks = await prisma.task.deleteMany({
      where: {
        status: "done",
        completedAt: { not: null, lt: completedTasksCutoff },
      },
    });

    if (oldCompletedTasks.length > 0) {
      const { taskAttachmentUrlsFromRow } = await import("./lib/task-attachments");
      const { deleteOwnedStorageUrls } = await import("./lib/firebase-storage");
      const urls = oldCompletedTasks.flatMap((row) =>
        taskAttachmentUrlsFromRow(row),
      );
      await deleteOwnedStorageUrls(urls);
    }

    if (deletedEvents.count > 0 || deletedTasks.count > 0) {
      console.log(
        `[cleanup] Removed ${deletedEvents.count} events >45d and ${deletedTasks.count} completed tasks >7mo`,
      );
    }
  } catch (err) {
    console.error("[cleanup] Error during cleanup:", err);
  }

  try {
    const { expirePendingOwnershipTransfers } =
      await import("./lib/ownership-transfer");
    const expired = await expirePendingOwnershipTransfers();
    if (expired > 0) {
      console.log(`[cleanup] Expired ${expired} ownership transfer(s)`);
    }
  } catch (err) {
    console.error("[cleanup] Ownership transfer expiry failed:", err);
  }

  // Orphan generic uploads only (users/.../uploads/) — daily, after a 7-day grace period.
  // Durable chat/task/post/profile media uses other prefixes and is never swept here.
  const now = Date.now();
  if (now - lastOrphanUploadCleanupAt >= ORPHAN_UPLOAD_CLEANUP_INTERVAL_MS) {
    lastOrphanUploadCleanupAt = now;
    try {
      const orphan = await cleanupOrphanUserUploads();
      if (orphan.scanned > 0 || orphan.deleted > 0 || orphan.errors > 0) {
        console.log(
          `[cleanup] Orphan uploads scanned=${orphan.scanned} deleted=${orphan.deleted} keptReferenced=${orphan.referencedSkipped} keptRecent=${orphan.tooNewSkipped} errors=${orphan.errors}`,
        );
        if (orphan.deletedSamples.length > 0) {
          console.log(
            `[cleanup] Orphan upload samples: ${orphan.deletedSamples.join(", ")}`,
          );
        }
        // High volume usually means a reference-collection miss — investigate before raising the cap.
        if (orphan.deleted >= 50) {
          console.warn(
            `[cleanup] Orphan upload volume high (deleted=${orphan.deleted}). Confirm durable media is not under users/.../uploads/.`,
          );
        }
      }
    } catch (err) {
      console.error("[cleanup] Orphan upload cleanup failed:", err);
    }
  }
}

// Run once on startup, then hourly (orphan uploads still only once per day).
void startupSchemaReady.then(runCleanup);
setInterval(runCleanup, 60 * 60 * 1000);

let healthSnapshotJobRunning = false;
async function runTeamHealthSnapshots() {
  if (healthSnapshotJobRunning) return;
  healthSnapshotJobRunning = true;
  try {
    const captured = await captureMissingDailyTeamHealthSnapshots();
    if (captured > 0) {
      console.log(`[team-health] captured ${captured} daily snapshot(s)`);
    }
  } catch (err) {
    console.error("[team-health] daily snapshot job failed:", err);
  } finally {
    healthSnapshotJobRunning = false;
  }
}

void startupSchemaReady.then(runTeamHealthSnapshots);
setInterval(() => void runTeamHealthSnapshots(), 60 * 60 * 1000);
setInterval(() => {
  void retryPlayReports().catch((error) => console.warn("[play-links] retry failed", error));
}, 15 * 60 * 1000);

// Admin push campaigns: send scheduled ones when due.
setInterval(() => {
  void startupSchemaReady
    .then(() => runDuePushCampaigns())
    .catch((error) => console.error("[push-campaigns] minute job failed:", error));
}, 60 * 1000);

// Scheduled forms and checklists: keep near-term occurrences created and overdue ones marked missed.
let formScheduleJobRunning = false;
async function runFormSchedules() {
  if (formScheduleJobRunning) return;
  formScheduleJobRunning = true;
  try {
    await formScheduleService.refreshStatuses();
    await formScheduleService.materializeAll(14);
  } catch (error) {
    console.error("[forms] schedule job failed:", error instanceof Error ? error.name : error);
  } finally {
    formScheduleJobRunning = false;
  }
}
void startupSchemaReady.then(runFormSchedules);
setInterval(() => void runFormSchedules(), 15 * 60 * 1000);

// Reminders are a lighter query, so they run every minute and never remind twice.
let formReminderJobRunning = false;
setInterval(() => {
  if (formReminderJobRunning) return;
  formReminderJobRunning = true;
  void startupSchemaReady
    .then(() => formScheduleService.sendReminders())
    .catch((error) => console.error("[forms] reminder job failed:", error instanceof Error ? error.name : error))
    .finally(() => { formReminderJobRunning = false; });
}, 60 * 1000);

// Re-schedule any pending meeting reminders after server restart
initMeetingReminders();

void import("./lib/enterprise-org-access")
  .then(({ detachAllEnterpriseOrgAdminsFromWorkspaces }) =>
    detachAllEnterpriseOrgAdminsFromWorkspaces(),
  )
  .then((result) => {
    if (result.removed > 0) {
      console.log(
        `[enterprise-org] detached ${result.removed} org admin workspace membership(s) across ${result.organizations} org(s)`,
      );
    }
  })
  .catch((err) => {
    console.warn(
      "[enterprise-org] detach org admins from workspaces failed:",
      err,
    );
  });

import { handleRealtimeUpgrade, realtimeWebsocket } from "./lib/realtime-ws";
import {
  checkInLiveTranscriptionWebsocket,
  handleCheckInLiveTranscriptionUpgrade,
  type CheckInLiveSocketData,
} from "./lib/check-in-live-transcription-ws";
import type { RealtimeSocketData } from "./lib/realtime-hub";

type AppSocketData = RealtimeSocketData | CheckInLiveSocketData;

const port = Number(process.env.PORT) || 3000;

console.log(
  senecaAvailable()
    ? "✅ Seneca coaching assistant enabled"
    : `⚠️ Seneca disabled — OPENAI_API_KEY missing or invalid (present=${senecaDiagnostics().present}, length=${senecaDiagnostics().length}, openAiRelatedEnvKeyNames=${JSON.stringify(senecaDiagnostics().openAiRelatedEnvKeyNames)}, railwayService=${senecaDiagnostics().railwayService ?? "n/a"})`,
);

console.log("✅ Realtime messaging WebSocket enabled at /api/realtime");
console.log(
  "✅ Check-in live transcription WebSocket enabled at /api/check-in-transcription",
);

/** Mount Better Auth after boot so Railway /health is never blocked by auth package init. */
void import("./lib/register-better-auth")
  .then(({ registerBetterAuthRoutes }) => registerBetterAuthRoutes(app as any))
  .then((enabled) => {
    if (enabled) {
      console.log("[better-auth] ready");
    }
  })
  .catch((err) => {
    console.error("[better-auth] deferred mount failed:", err);
  });

export default {
  port,
  hostname: "0.0.0.0",
  maxRequestBodySize: 50 * 1024 * 1024,
  async fetch(
    req: Request,
    server: {
      upgrade: (req: Request, options: { data: AppSocketData }) => boolean;
    },
  ) {
    const url = new URL(req.url);
    if (url.pathname === "/api/realtime") {
      return handleRealtimeUpgrade(req, server as any);
    }
    if (url.pathname === "/api/check-in-transcription") {
      return handleCheckInLiveTranscriptionUpgrade(req, server as any);
    }
    return app.fetch(req);
  },
  websocket: {
    open(ws: import("bun").ServerWebSocket<AppSocketData>) {
      if (ws.data && "kind" in ws.data && ws.data.kind === "check_in_live_transcription") {
        checkInLiveTranscriptionWebsocket.open(ws as any);
        return;
      }
      realtimeWebsocket.open(ws as any);
    },
    message(ws: import("bun").ServerWebSocket<AppSocketData>, message: string | Buffer) {
      if (ws.data && "kind" in ws.data && ws.data.kind === "check_in_live_transcription") {
        checkInLiveTranscriptionWebsocket.message(ws as any, message);
        return;
      }
      void realtimeWebsocket.message(ws as any, message);
    },
    close(ws: import("bun").ServerWebSocket<AppSocketData>) {
      if (ws.data && "kind" in ws.data && ws.data.kind === "check_in_live_transcription") {
        checkInLiveTranscriptionWebsocket.close(ws as any);
        return;
      }
      realtimeWebsocket.close(ws as any);
    },
  },
};
