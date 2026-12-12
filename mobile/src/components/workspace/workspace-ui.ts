import { colors, elevation, palette, radii, space } from "@/theme";

/** Shared Workspace Calendar/Tasks density — matches Chat list cards. */
export const WS = {
  pageGutter: space.pagePad,
  sectionGap: space.sm,
  cardRadius: radii.card,
  cardBorder: colors.borderCard,
  title: 13,
  titleWeight: "600" as const,
  body: 11,
  meta: 10,
  control: 11,
  controlWeight: "700" as const,
  /** One geometry for every control on the screen: 32pt buttons inside a 38pt row. */
  controlHeight: 32,
  controlTrackPad: 3,
  controlRowHeight: 38,
  ink: colors.textPrimary,
  muted: colors.textSecondary,
  faint: colors.textMuted,
  surface: colors.surface,
  /** Page sheet behind Workspace cards. */
  pageBg: colors.pageBg,
  chipBg: colors.surfaceSecondary,
  accent: colors.brand,
};

/**
 * The frame both columns of a split Workspace page share. Same radius, stroke,
 * and fill as the calendar month card, so switching tabs does not change the box.
 */
export const splitPaneCard = {
  flex: 1,
  minHeight: 0,
  backgroundColor: colors.surface,
  borderRadius: 18,
  borderWidth: 1,
  borderColor: palette.cardBorder,
  overflow: "hidden" as const,
};

/**
 * Stage 4 Workspace Overview chrome — shared radii, type, and interaction
 * without flattening Pulse / Stars distinctive identities.
 */
export const overviewChrome = {
  /** Matches elevation.card; Agenda / Operations / supporting cards. */
  cardRadius: elevation.card.borderRadius as number,
  cardBorder: palette.cardBorder,
  cardBorderWidth: 1,
  headerPadH: 10,
  headerPadV: 8,
  bodyPad: 12,
  sectionGap: 10,
  splitGap: 12,
  headerIcon: 32,
  headerIconRadius: 10,
  headerGlyph: 17,
  /** Minimum comfortable control height (Today, Manage, period chips). */
  touchMin: 32,
  pressedOpacity: 0.72,
  secondary: palette.inkSecondary,
  muted: palette.inkMuted,
  metricWeight: "700" as const,
} as const;

export const overviewType = {
  /** Section headings — semibold, not heavy bold. */
  heading: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "600" as const,
    letterSpacing: -0.28,
  },
  /** Item / row titles — medium. */
  rowTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500" as const,
  },
  /** Supporting descriptions — regular. */
  supporting: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "400" as const,
  },
  meta: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "400" as const,
  },
  metric: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "700" as const,
    fontVariant: ["tabular-nums"] as const,
    letterSpacing: -0.2,
  },
};
