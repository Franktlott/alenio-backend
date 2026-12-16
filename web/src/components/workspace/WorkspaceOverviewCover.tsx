import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, ImagePlus, MoreHorizontal, RotateCcw, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { saveWebTeamCover, type WebTeamDetail } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { calendarDayFromInstant, resolveTimeZone } from "../../lib/timezone";
import { resolveUserImageUrl } from "../../lib/user-avatar";
import "./workspace-overview-cover.css";

const SIGNATURE_COVER = "/alenio-signature-cover.jpg";
const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_COVER_BYTES = 10 * 1024 * 1024;

export function WorkspaceOverviewCover({
  teamId,
  name,
  image,
  coverImage,
  timezone,
  memberCount,
  canEdit,
}: {
  teamId: string;
  name: string;
  image?: string | null;
  coverImage?: string | null;
  timezone?: string | null;
  memberCount?: number;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const [brokenLogo, setBrokenLogo] = useState<string | null>(null);
  const [brokenCover, setBrokenCover] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const queryKey = queryKeys.teamDetail(teamId);
  const save = useMutation({
    mutationFn: (file: File | null) => saveWebTeamCover(teamId, file),
    onSuccess: async ({ coverImage: nextCover }) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<WebTeamDetail>(queryKey, (detail) =>
        detail ? { ...detail, coverImage: nextCover } : detail,
      );
    },
  });
  const logo = resolveUserImageUrl(image);
  const customCover = resolveUserImageUrl(coverImage);
  const coverSrc = customCover && customCover !== brokenCover ? customCover : SIGNATURE_COVER;
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: "long", month: "short", day: "numeric", year: "numeric", timeZone: resolveTimeZone(timezone),
  });
  const uploadLabel = customCover ? "Change cover" : "Upload custom cover";
  const error = validationError ?? save.error?.message;
  const closeMenu = () => {
    if (!menu.current) return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
  };

  return (
    <>
      <header
        className={`ws-overview-cover${coverSrc !== SIGNATURE_COVER ? " ws-overview-cover--custom" : ""}${memberCount !== undefined || canEdit ? " ws-overview-cover--with-footer" : ""}`}
        data-testid="workspace-overview-cover"
      >
        <div className="ws-overview-cover-media" aria-hidden="true">
          <img
            key={coverSrc}
            src={coverSrc}
            alt=""
            className="ws-overview-cover-photo"
            onError={(event) => {
              if (coverSrc !== SIGNATURE_COVER) setBrokenCover(coverSrc);
              else event.currentTarget.hidden = true;
            }}
          />
          <div className="ws-overview-cover-scrim" />
        </div>
        <div className="ws-overview-cover-identity">
          {logo && logo !== brokenLogo ? (
            <img src={logo} alt="" className="ws-overview-cover-logo" onError={() => setBrokenLogo(logo)} />
          ) : (
            <span className="ws-overview-cover-logo ws-overview-cover-logo--fallback" aria-hidden="true">
              <Building2 size={21} />
            </span>
          )}
          <div className="ws-overview-cover-copy">
            <h1 title={name}>{name}</h1>
            <time dateTime={calendarDayFromInstant(now, timezone)}>{dateLabel}</time>
          </div>
        </div>
        {canEdit ? (
          <>
            <input
              ref={fileInput}
              type="file"
              accept={COVER_TYPES.join(",")}
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (!file || save.isPending) return;
                save.reset();
                if (!COVER_TYPES.includes(file.type) || file.size === 0 || file.size > MAX_COVER_BYTES) {
                  setValidationError("Choose a JPEG, PNG, or WebP image up to 10 MB.");
                  return;
                }
                setValidationError(null);
                save.mutate(file);
              }}
            />
            <details
              ref={menu}
              className="ws-overview-cover-actions"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.stopPropagation();
                  closeMenu();
                }
              }}
            >
              <summary aria-label="Workspace cover options" title="Workspace cover options">
                <MoreHorizontal size={19} aria-hidden="true" />
              </summary>
              <div className="ws-overview-cover-menu">
                <button type="button" disabled={save.isPending} onClick={() => {
                  closeMenu();
                  fileInput.current?.click();
                }}>
                  <ImagePlus size={16} aria-hidden="true" />
                  {uploadLabel}
                </button>
                {customCover ? (
                  <button type="button" disabled={save.isPending} onClick={() => {
                    closeMenu();
                    setValidationError(null);
                    save.mutate(null);
                  }}>
                    <RotateCcw size={15} aria-hidden="true" />
                    Reset to Alenio Signature Cover
                  </button>
                ) : null}
              </div>
            </details>
          </>
        ) : null}
        {memberCount !== undefined || canEdit ? (
          <div className="ws-overview-cover-footer">
            {memberCount !== undefined ? (
              <span className="ws-overview-cover-members" data-testid="workspace-overview-member-count">
                <span className="ws-overview-cover-member-icon" aria-hidden="true"><Users size={14} /></span>
                {memberCount.toLocaleString()} {memberCount === 1 ? "member" : "members"}
              </span>
            ) : null}
            {canEdit ? (
              <Link className="ws-overview-cover-manage" to="/workspace/members" data-testid="workspace-overview-manage">
                Manage workspace <ChevronRight size={14} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        ) : null}
      </header>
      {error ? <p className="ws-overview-cover-error" role="alert">{error}</p> : null}
      <span className="ws-overview-cover-status" role="status">
        {save.isPending ? "Saving workspace cover…" : save.isSuccess ? "Workspace cover saved." : ""}
      </span>
    </>
  );
}
