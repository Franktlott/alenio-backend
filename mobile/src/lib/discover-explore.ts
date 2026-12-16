import type { DiscoverArticleSummary, DiscoverCategory } from "./discover";

export function exploreTopics(
  articles: readonly DiscoverArticleSummary[],
  categories: readonly DiscoverCategory[],
  activeSlug: string,
): DiscoverCategory[] {
  const topics = new Map<string, DiscoverCategory>();
  for (const article of articles) {
    if (article.category) topics.set(article.category.slug, article.category);
  }
  for (const category of categories) {
    if (topics.has(category.slug) || category.slug === activeSlug) {
      topics.set(category.slug, category);
    }
  }
  return [...topics.values()].sort((a, b) => a.displayOrder - b.displayOrder);
}

function publishedTime(article: DiscoverArticleSummary) {
  return (article.publishedAt ? Date.parse(article.publishedAt) : 0) || 0;
}

export function selectExploreArticles(
  articles: readonly DiscoverArticleSummary[],
  topic: string,
  query: string,
) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching = articles.filter((article) => {
    if (topic && article.category?.slug !== topic) return false;
    const text = [article.title, article.excerpt, article.category?.name].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  }).sort((a, b) => publishedTime(b) - publishedTime(a));

  if (words.length) return { lead: undefined, curated: false, latest: matching };

  const curated = matching.filter((article) => topic ? article.featuredInCategory : article.isFeatured)
    .sort((a, b) => a.displayOrder - b.displayOrder)[0];
  const lead = curated ?? matching[0];
  return { lead, curated: Boolean(curated), latest: matching.filter((article) => article.id !== lead?.id) };
}
