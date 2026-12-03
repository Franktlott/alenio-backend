/** My Network posts are network-only (workspace audience removed). */
export type PostAudienceKind = "network";

export type PostAudience = {
  kind: PostAudienceKind;
};

export type PostAudienceOption = {
  key: string;
  kind: PostAudienceKind;
  title: string;
  subtitle: string;
};

export function postAudienceKey(audience: PostAudience): string {
  return audience.kind;
}

/** Params like teamId are ignored — posting always goes to My Network. */
export function postAudienceFromParams(_input?: {
  scope?: string;
  teamId?: string;
  teamName?: string;
}): PostAudience {
  return { kind: "network" };
}

export function buildPostAudienceOptions(_input?: {
  teams?: Array<{ id: string; name: string }>;
  networkConnectionCount?: number | null;
}): PostAudienceOption[] {
  return [
    {
      key: "network",
      kind: "network",
      title: "My network",
      subtitle: "People you’re connected with",
    },
  ];
}

export function networkAudienceSubtitle(count?: number | null): string {
  if (typeof count === "number" && count > 0) {
    return `${count} connection${count === 1 ? "" : "s"}`;
  }
  return "People you’re connected with";
}

/** Chip / confirm copy: where this post will go. */
export function postDestinationSummary(
  _audience?: PostAudience,
  networkConnectionCount?: number | null,
): { title: string; detail: string } {
  return {
    title: "My network",
    detail: networkAudienceSubtitle(networkConnectionCount),
  };
}

export function postDestinationConfirmCopy(
  _audience?: PostAudience,
  networkConnectionCount?: number | null,
): { title: string; body: string } {
  const summary = postDestinationSummary({ kind: "network" }, networkConnectionCount);
  return {
    title: "Post to your network?",
    body: `This update goes to ${summary.detail.toLowerCase()}.`,
  };
}

export function resolvePostAudience(
  _option?: PostAudienceOption,
  _teams?: Array<{ id: string; name: string }>,
): PostAudience {
  return { kind: "network" };
}
