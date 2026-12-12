import { colors, tones } from "@/theme";

// Overview and Calendar chrome only. The app's brand and event palettes are separate.
const light = {
  header: ["#F0EFF7", "#F5F5F9", "#EEEBF6"],
  surface: "#FFFFFF",
  neutral: "#F7F8FA",
  border: "#E3E4EB",
  divider: "#EBEBF1",
  ink: "#19172B",
  secondary: "#56556B",
  muted: "#66677B",
  soft: "#EEEBF6",
  control: "#FFFFFF",
  accent: "#6243A5",
  plum: "#483477",
  track: "#CAC7DC",
  zeroTrack: "#DAD8E7",
  overdue: tones.danger.fg,
  overdueFill: tones.danger.bg,
  success: colors.success,
  successInk: tones.success.fg,
} as const;

const dark = {
  header: ["#25263B", "#26273A", "#2B2A42"],
  surface: "#1A1B29",
  neutral: "#212233",
  border: "#37394E",
  divider: "#303246",
  ink: "#F2F1FA",
  secondary: "#C2C1D6",
  muted: "#AAAAC1",
  soft: "#30304A",
  control: "#34354D",
  accent: "#BAA9EB",
  plum: "#D7CCF5",
  track: "#545570",
  zeroTrack: "#474862",
  overdue: "#F4A9AD",
  overdueFill: "#462831",
  success: "#6BD6AB",
  successInk: "#6BD6AB",
} as const;

export const workspaceColors = { light, dark } as const;

export type WorkspaceColors = (typeof workspaceColors)[keyof typeof workspaceColors];

export function workspaceColorsFor(isDark: boolean): WorkspaceColors {
  return isDark ? dark : light;
}

export const workspaceSelection = {
  gradient: [light.accent, light.plum],
  ink: "#FFFFFF",
  secondary: "#EFEBFA",
  dot: "#DCD4F2",
} as const;
