import { api } from "@/lib/api/api";
import { articlesForHome } from "@/lib/discover-selection";

export { articlesForHome };

export type DiscoverCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string | null;
  displayOrder: number;
};

export type DiscoverArticleSummary = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  category: DiscoverCategory | null;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  readingTimeMinutes: number;
  isFeatured: boolean;
  featuredInCategory: boolean;
  displayOrder: number;
  publishedAt: string | null;
  lastPublishedAt?: string | null;
  authorName?: string;
  updatedAt: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** "By the Alenio Team · Updated Nov 6, 2026". Says "Published" until it has been republished on a later day. */
export function discoverByline(article: {
  authorName?: string | null;
  publishedAt?: string | null;
  lastPublishedAt?: string | null;
}): { author: string; when: string | null } {
  const author = article.authorName?.trim() || "the Alenio Team";
  const published = article.publishedAt ? new Date(article.publishedAt) : null;
  const last = article.lastPublishedAt ? new Date(article.lastPublishedAt) : published;
  if (!last || Number.isNaN(last.getTime())) return { author, when: null };
  const updated = published && !Number.isNaN(published.getTime()) && last.getTime() - published.getTime() > DAY_MS;
  const date = last.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return { author, when: `${updated ? "Updated" : "Published"} ${date}` };
}

export type DiscoverMark = { type?: string; attrs?: { href?: string } };
export type DiscoverNode = {
  type?: string;
  text?: string;
  marks?: DiscoverMark[];
  attrs?: { level?: number; src?: string; alt?: string | null; [key: string]: unknown };
  content?: DiscoverNode[];
};

export type DiscoverArticleDetail = DiscoverArticleSummary & {
  content: { type: "doc"; content: DiscoverNode[] };
  senecaEnabled: boolean;
  senecaPrompt: string;
  senecaContext: string;
  viewCount: number;
};

/** Home Explore carousel: featured articles first, topped up with the newest. */
export async function fetchHomeDiscoverArticles(): Promise<DiscoverArticleSummary[]> {
  const LIMIT = 5;
  try {
    const [featured, recent] = await Promise.all([
      api
        .get<DiscoverArticleSummary[]>(
          `/api/discover/articles?featured=1&limit=${LIMIT}`,
        )
        .catch(() => [] as DiscoverArticleSummary[]),
      api
        .get<DiscoverArticleSummary[]>(`/api/discover/articles?limit=${LIMIT}`)
        .catch(() => [] as DiscoverArticleSummary[]),
    ]);
    const seen = new Set<string>();
    const merged: DiscoverArticleSummary[] = [];
    for (const article of [...featured, ...recent]) {
      if (seen.has(article.slug)) continue;
      seen.add(article.slug);
      merged.push(article);
      if (merged.length >= LIMIT) break;
    }
    return merged;
  } catch {
    return [];
  }
}

export function fetchDiscoverArticles() {
  return api.get<DiscoverArticleSummary[]>("/api/discover/articles?limit=50");
}

export function fetchDiscoverCategories() {
  return api.get<DiscoverCategory[]>("/api/discover/categories");
}

export function fetchDiscoverArticle(slug: string) {
  return api.get<DiscoverArticleDetail>(
    `/api/discover/articles/${encodeURIComponent(slug)}`,
  );
}

export function recordDiscoverView(slug: string) {
  return api.post<{ viewCount: number }>(
    `/api/discover/articles/${encodeURIComponent(slug)}/view`,
    {},
  );
}
