import { apiGetJson, apiPostJson, apiPutJson } from "./api";

export type NetworkWelcomeDestination =
  | "find_people"
  | "create_post"
  | "explore_feed"
  | "connections"
  | "discover"
  | "home"
  | "external_url";

export type NetworkWelcomeAction = {
  id: string;
  label: string;
  destinationType: NetworkWelcomeDestination;
  destinationValue?: string | null;
  /** Button placement relative to the cover media. Default "below". */
  position?: "above" | "below";
  /** Tapping the cover media also runs this action. */
  linkMedia?: boolean;
};

export type NetworkWelcomeContent = {
  headline: string;
  body: string;
  mediaUrl: string | null;
  mediaKind: "image" | "video" | null;
  mediaAlt: string | null;
  actions: NetworkWelcomeAction[];
  displayBehavior: "natural" | "empty_only" | "pinned";
  visibilityDuration: "24h" | "7d" | "14d" | "30d" | "none";
  dismissible: boolean;
};

export type NetworkWelcomeConfig = {
  kind: "network_welcome";
  enabled: boolean;
  status: string;
  published: NetworkWelcomeContent;
  draft: NetworkWelcomeContent;
  publishedAt: string | null;
  publishedRevision: number;
  updatedAt: string;
  analytics: {
    impressions: number;
    uniqueImpressions: number;
    actionClicks: number;
    dismissals: number;
    clickThroughRatePct: number;
  };
};

export type FeaturedContentItem = {
  kind: string;
  title: string;
  description: string;
  enabled: boolean;
  status: string;
  updatedAt: string;
};

export async function fetchFeaturedContentCatalog() {
  return apiGetJson<{ data: { items: FeaturedContentItem[] } }>(
    "/api/admin/featured-content",
  );
}

export async function fetchNetworkWelcomeConfig() {
  return apiGetJson<{ data: NetworkWelcomeConfig }>(
    "/api/admin/featured-content/network-welcome",
  );
}

export async function saveNetworkWelcomeDraft(body: {
  enabled?: boolean;
  headline: string;
  body: string;
  mediaUrl?: string | null;
  mediaKind?: "image" | "video" | null;
  mediaAlt?: string | null;
  actions?: NetworkWelcomeAction[];
  displayBehavior?: NetworkWelcomeContent["displayBehavior"];
  visibilityDuration?: NetworkWelcomeContent["visibilityDuration"];
  dismissible?: boolean;
}) {
  return apiPutJson<{ data: NetworkWelcomeConfig }>(
    "/api/admin/featured-content/network-welcome",
    body,
  );
}

export async function publishNetworkWelcome() {
  return apiPostJson<{ data: NetworkWelcomeConfig }>(
    "/api/admin/featured-content/network-welcome/publish",
    {},
  );
}

export async function disableNetworkWelcome() {
  return apiPostJson<{ data: NetworkWelcomeConfig }>(
    "/api/admin/featured-content/network-welcome/disable",
    {},
  );
}
