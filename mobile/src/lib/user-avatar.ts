import { getBackendUrl } from "./backend-url";

let backendUrl = "";
try {
  backendUrl = getBackendUrl();
} catch {
  backendUrl = "";
}

export function resolveUserImageUrl(image?: string | null): string | null {
  if (!image?.trim()) return null;
  const trimmed = image.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/") && backendUrl) return `${backendUrl}${trimmed}`;
  return trimmed;
}

export function userInitials(user: { name?: string | null; email?: string | null }): string {
  const label = user.name?.trim() || user.email?.trim() || "";
  const parts = label.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  if (parts.length === 1 && parts[0]!.length >= 2) return parts[0]!.slice(0, 2).toUpperCase();
  if (parts.length === 1) return parts[0]![0]!.toUpperCase();
  return "?";
}

export function teamInitials(team: { name?: string | null }): string {
  const words = (team.name?.trim() || "").split(/\s+/).filter(Boolean);
  // Store numbers don't need to become a second initial when a name is present.
  const namedWords = words.filter((word) => !/^\p{N}+$/u.test(word));
  const parts = namedWords.length ? namedWords : words;
  return parts.slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase() || "W";
}

export function dmOtherParticipant(
  conv: {
    recipient?: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      isWorkplaceConnected?: boolean;
      activeNow?: boolean;
      lastActiveAt?: string | null;
    } | null;
    participants?: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      isWorkplaceConnected?: boolean;
      activeNow?: boolean;
      lastActiveAt?: string | null;
    }[];
  },
  currentUserId: string,
) {
  if (conv.recipient) return conv.recipient;
  return conv.participants?.find((p) => p.id !== currentUserId) ?? null;
}
