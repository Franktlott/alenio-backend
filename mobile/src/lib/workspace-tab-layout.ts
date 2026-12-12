export function workspaceTabLayout(width: number, fontScale: number, hasBadge: boolean, allowIcons = true) {
  // Budget for the longest label, an optional badge, and the track edges.
  const label = Math.ceil(64 * fontScale);
  const badge = hasBadge ? Math.max(26, Math.ceil(21 * fontScale)) + 6 : 0;
  const textTab = label + badge + 8;
  if (allowIcons && width >= 8 + 4 * (textTab + 20)) return "icons";
  if (width >= 8 + 4 * textTab) return "labels";
  return "two-row";
}
