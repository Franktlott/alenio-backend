import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ImagePlus,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ContentSectionTabs } from "../../components/admin/ContentSectionTabs";
import { EnterprisePageLoading } from "../../components/EnterprisePageLoading";
import { useEnterpriseShell } from "../../contexts/EnterpriseShellContext";
import {
  disableNetworkWelcome,
  fetchNetworkWelcomeConfig,
  publishNetworkWelcome,
  saveNetworkWelcomeDraft,
  type NetworkWelcomeAction,
  type NetworkWelcomeContent,
  type NetworkWelcomeDestination,
} from "../../lib/admin-featured-content-api";
import { uploadFeedPostMedia } from "../../lib/api";
import { validateWelcomeCoverFile } from "../../lib/network-welcome-media";
import { staffCan } from "../../lib/staff-access";
import "../discover/discover-manage.css";
import "./featured-content.css";

const QUERY_KEY = ["admin-featured-network-welcome"] as const;

const DESTINATION_OPTIONS: { value: NetworkWelcomeDestination; label: string }[] =
  [
    { value: "find_people", label: "Find people" },
    { value: "create_post", label: "Create a post" },
    { value: "explore_feed", label: "Explore feed" },
    { value: "connections", label: "Connections" },
    { value: "discover", label: "Explore (Discover)" },
    { value: "home", label: "Home" },
    { value: "external_url", label: "Open a web link" },
  ];

const DISPLAY_OPTIONS: {
  value: NetworkWelcomeContent["displayBehavior"];
  label: string;
  hint: string;
}[] = [
  {
    value: "natural",
    label: "Natural feed placement",
    hint: "Starts near the top for new users; newer genuine posts can appear above it.",
  },
  {
    value: "empty_only",
    label: "Empty feed only",
    hint: "Show only when there is no genuine Network activity.",
  },
  {
    value: "pinned",
    label: "Pinned to top",
    hint: "Stays above other posts until it expires or is dismissed.",
  },
];

const DURATION_OPTIONS: {
  value: NetworkWelcomeContent["visibilityDuration"];
  label: string;
}[] = [
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "14d", label: "14 days" },
  { value: "30d", label: "30 days" },
  { value: "none", label: "No expiration" },
];

/** The post has one optional behavior: tapping the image opens a place in Alenio. */
function imageTapAction(
  destinationType: NetworkWelcomeDestination = "connections",
  destinationValue: string | null = null,
): NetworkWelcomeAction {
  return {
    id: "image_tap",
    label: "Open",
    destinationType,
    destinationValue,
    position: "below",
    linkMedia: true,
  };
}

function normalizeDraft(draft: NetworkWelcomeContent): NetworkWelcomeContent {
  const tap =
    draft.actions?.find((row) => row.linkMedia) ?? draft.actions?.[0] ?? null;
  return {
    ...draft,
    actions: [
      tap
        ? imageTapAction(tap.destinationType, tap.destinationValue ?? null)
        : imageTapAction(),
    ],
  };
}

export function FeaturedContentPage() {
  const { me } = useEnterpriseShell();
  const canEdit = staffCan(me, "content.edit");
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchNetworkWelcomeConfig,
    retry: 1,
  });

  const config = data?.data;
  const [draft, setDraft] = useState<NetworkWelcomeContent | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!config) return;
    setDraft(normalizeDraft(config.draft));
    setEnabled(config.enabled);
  }, [config]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error("Nothing to save");
      return saveNetworkWelcomeDraft({
        enabled,
        ...draft,
      });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(QUERY_KEY, res);
      setMessage("Draft saved.");
    },
    onError: (err: Error) => setMessage(err.message || "Could not save."),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error("Nothing to publish");
      await saveNetworkWelcomeDraft({ enabled: true, ...draft });
      return publishNetworkWelcome();
    },
    onSuccess: (res) => {
      queryClient.setQueryData(QUERY_KEY, res);
      setEnabled(true);
      setMessage("Published. Eligible new users will see this in My Network.");
    },
    onError: (err: Error) => setMessage(err.message || "Could not publish."),
  });

  const disableMutation = useMutation({
    mutationFn: disableNetworkWelcome,
    onSuccess: (res) => {
      queryClient.setQueryData(QUERY_KEY, res);
      setEnabled(false);
      setMessage("Welcome post disabled.");
    },
    onError: (err: Error) => setMessage(err.message || "Could not disable."),
  });

  const analytics = config?.analytics;
  const busy =
    saveMutation.isPending ||
    publishMutation.isPending ||
    disableMutation.isPending;

  const uploadCover = async (file: File) => {
    const check = await validateWelcomeCoverFile(file);
    if (!check.ok) {
      setMessage(check.message);
      return;
    }
    try {
      const uploaded = await uploadFeedPostMedia(file);
      setDraft((current) =>
        current
          ? {
              ...current,
              mediaUrl: uploaded.url,
              mediaKind: file.type.startsWith("video/") ? "video" : "image",
            }
          : current,
      );
      setMessage(
        file.type.startsWith("image/")
          ? "Cover uploaded. 16:9 landscape will display cleanly in the feed."
          : "Cover uploaded.",
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Upload failed");
    }
  };

  if (isError) {
    return (
      <div className="dm-page">
        <ContentSectionTabs active="featured" />
        <p className="dm-error">{(error as Error).message}</p>
      </div>
    );
  }

  if (isLoading || !config || !draft) {
    return <EnterprisePageLoading label="Loading featured content…" />;
  }

  return (
    <div className="dm-page fc-page" data-testid="featured-content-page">
      <ContentSectionTabs active="featured" />

      <header className="dm-header">
        <div>
          <p className="dm-kicker">Content Manager</p>
          <h1 className="dm-title">Network Welcome Post</h1>
          <p className="dm-subtitle">
            Server-driven welcome for new My Network users. Edit once — mobile,
            tablet, and web update without a new build.
          </p>
        </div>
      </header>

      {message ? (
        <p className="fc-banner" role="status">
          {message}
          <button type="button" onClick={() => setMessage(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </p>
      ) : null}

      {config?.status === "published" && config.enabled ? (
        <p className="fc-banner fc-banner--live" role="status">
          Live — eligible new My Network users can see this post.
        </p>
      ) : (
        <p className="fc-banner fc-banner--draft" role="status">
          Draft — not showing in the app yet. Turn Enable on and click Publish
          to make it live.
        </p>
      )}

      <div className="fc-layout">
        <section className="fc-panel">
          <div className="fc-toggle-row">
            <div>
              <h2 className="fc-section-title">Enable welcome post</h2>
              <p className="fc-hint">
                Show this in My Network for people whose accounts are still
                within the “Visibility after account creation” period below
                (for example, the first 7 days). Enable alone is not enough —
                you still need Publish.
              </p>
            </div>
            <label className="fc-switch">
              <input
                type="checkbox"
                checked={enabled}
                disabled={!canEdit || busy}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span />
            </label>
          </div>

          <div className="fc-field">
            <label htmlFor="fc-headline">Headline</label>
            <input
              id="fc-headline"
              value={draft.headline}
              disabled={!canEdit || busy}
              maxLength={120}
              onChange={(e) =>
                setDraft((current) =>
                  current ? { ...current, headline: e.target.value } : current,
                )
              }
            />
          </div>

          <div className="fc-field">
            <label htmlFor="fc-body">Message</label>
            <textarea
              id="fc-body"
              value={draft.body}
              disabled={!canEdit || busy}
              maxLength={500}
              rows={5}
              onChange={(e) =>
                setDraft((current) =>
                  current ? { ...current, body: e.target.value } : current,
                )
              }
            />
            <span className="fc-count">{draft.body.length} / 500</span>
          </div>

          <div className="fc-field">
            <span className="fc-label">Cover media (optional)</span>
            {draft.mediaUrl ? (
              <div className="fc-media">
                {draft.mediaKind === "video" ? (
                  <video src={draft.mediaUrl} controls />
                ) : (
                  <img src={draft.mediaUrl} alt={draft.mediaAlt ?? ""} />
                )}
                <div className="fc-media-actions">
                  <label className="dm-btn dm-btn--ghost">
                    Replace
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/*"
                      hidden
                      disabled={!canEdit || busy}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        await uploadCover(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="dm-btn dm-btn--ghost"
                    disabled={!canEdit || busy}
                    onClick={() =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              mediaUrl: null,
                              mediaKind: null,
                              mediaAlt: null,
                            }
                          : current,
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
                <p className="fc-upload-note">
                  Replacements must be 16:9 landscape (about 1600×900, ≥1200px
                  wide, under 6 MB). Tall or square files are rejected.
                </p>
              </div>
            ) : (
              <label className="fc-upload">
                <span className="fc-upload-main">
                  <ImagePlus size={18} />
                  Upload cover media
                </span>
                <span className="fc-upload-note">
                  16:9 landscape only — about 1600×900, at least 1200px wide,
                  under 6 MB. JPG, PNG, WebP, or short video. Tall/square files
                  are rejected so the feed won’t crop your creative.
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/*"
                  hidden
                  disabled={!canEdit || busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    await uploadCover(file);
                  }}
                />
              </label>
            )}
          </div>

          <div className="fc-field">
            <label className="fc-label" htmlFor="fc-tap">
              When the image is tapped
            </label>
            <select
              id="fc-tap"
              className="fc-select"
              value={draft.actions[0]?.destinationType ?? "connections"}
              disabled={!canEdit || busy}
              onChange={(e) => {
                const destinationType = e.target
                  .value as NetworkWelcomeDestination;
                setDraft((current) =>
                  current
                    ? { ...current, actions: [imageTapAction(destinationType)] }
                    : current,
                );
              }}
            >
              {DESTINATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {draft.actions[0]?.destinationType === "external_url" ? (
              <input
                className="fc-select"
                value={draft.actions[0]?.destinationValue ?? ""}
                placeholder="https://…"
                disabled={!canEdit || busy}
                onChange={(e) => {
                  const value = e.target.value;
                  setDraft((current) =>
                    current
                      ? {
                          ...current,
                          actions: [imageTapAction("external_url", value)],
                        }
                      : current,
                  );
                }}
              />
            ) : null}
            <p className="fc-hint">
              Members who tap the cover image go here. Defaults to Connections.
            </p>
          </div>

          <fieldset className="fc-fieldset">
            <legend>Display behavior</legend>
            {DISPLAY_OPTIONS.map((opt) => (
              <label key={opt.value} className="fc-radio">
                <input
                  type="radio"
                  name="displayBehavior"
                  checked={draft.displayBehavior === opt.value}
                  disabled={!canEdit || busy}
                  onChange={() =>
                    setDraft((current) =>
                      current
                        ? { ...current, displayBehavior: opt.value }
                        : current,
                    )
                  }
                />
                <span>
                  <strong>{opt.label}</strong>
                  <em>{opt.hint}</em>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="fc-field">
            <label htmlFor="fc-duration">
              Visibility after account creation
            </label>
            <p className="fc-hint" style={{ marginBottom: 8 }}>
              How long after someone joins Alenio they can still see this welcome
              post. After that, it stops showing for them.
            </p>
            <select
              id="fc-duration"
              value={draft.visibilityDuration}
              disabled={!canEdit || busy}
              onChange={(e) =>
                setDraft((current) =>
                  current
                    ? {
                        ...current,
                        visibilityDuration: e.target
                          .value as NetworkWelcomeContent["visibilityDuration"],
                      }
                    : current,
                )
              }
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <label className="fc-check">
            <input
              type="checkbox"
              checked={draft.dismissible}
              disabled={!canEdit || busy}
              onChange={(e) =>
                setDraft((current) =>
                  current
                    ? { ...current, dismissible: e.target.checked }
                    : current,
                )
              }
            />
            Users can dismiss this post
          </label>

          {canEdit ? (
            <div className="fc-footer-actions">
              <button
                type="button"
                className="dm-btn dm-btn--ghost"
                disabled={busy}
                onClick={() => saveMutation.mutate()}
              >
                Save draft
              </button>
              {enabled && config?.status === "published" ? (
                <button
                  type="button"
                  className="dm-btn dm-btn--ghost"
                  disabled={busy}
                  onClick={() => disableMutation.mutate()}
                >
                  Disable
                </button>
              ) : null}
              <button
                type="button"
                className="dm-btn dm-btn--primary"
                disabled={busy}
                onClick={() => publishMutation.mutate()}
                data-testid="featured-welcome-publish"
              >
                {publishMutation.isPending ? "Publishing…" : "Publish"}
              </button>
            </div>
          ) : null}
        </section>

        <aside className="fc-side">
          <div className="fc-preview-card">
            <div className="fc-preview-head">
              <img src="/alenio-icon.png" alt="" className="fc-preview-logo" />
              <div>
                <div className="fc-preview-name">
                  Alenio Network{" "}
                  <span className="fc-verified" aria-label="Verified" />
                </div>
                <div className="fc-preview-meta">now · Preview</div>
              </div>
            </div>
            {draft.headline ? (
              <h3 className="fc-preview-headline">{draft.headline}</h3>
            ) : null}
            <p className="fc-preview-body">{draft.body || "Post text"}</p>
            {draft.mediaUrl ? (
              draft.mediaKind === "video" ? (
                <video
                  src={draft.mediaUrl}
                  className="fc-preview-media"
                  controls
                />
              ) : (
                <img
                  src={draft.mediaUrl}
                  alt=""
                  className="fc-preview-media"
                />
              )
            ) : null}
            <div className="fc-preview-engage" aria-hidden>
              <span>Like</span>
              <span>Comment</span>
            </div>
          </div>

          <div className="fc-analytics">
            <h2 className="fc-section-title">
              <Sparkles size={16} /> Analytics
            </h2>
            <dl>
              <div>
                <dt>Unique impressions</dt>
                <dd>{analytics?.uniqueImpressions ?? 0}</dd>
              </div>
              <div>
                <dt>Action clicks</dt>
                <dd>{analytics?.actionClicks ?? 0}</dd>
              </div>
              <div>
                <dt>Dismissals</dt>
                <dd>{analytics?.dismissals ?? 0}</dd>
              </div>
              <div>
                <dt>Click-through</dt>
                <dd>{analytics?.clickThroughRatePct ?? 0}%</dd>
              </div>
            </dl>
            <p className="fc-hint">
              Status: <strong>{config?.status ?? "draft"}</strong>
              {config?.publishedAt
                ? ` · Published ${new Date(config.publishedAt).toLocaleString()}`
                : null}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
