import { describe, expect, test } from "bun:test";
import { exploreTopics, selectExploreArticles } from "./discover-explore";
import { articlesForHome } from "./discover-selection";
import type { DiscoverArticleSummary } from "./discover";

function article(slug: string): DiscoverArticleSummary {
  return {
    id: slug,
    title: slug,
    slug,
    excerpt: "",
    category: null,
    coverImageUrl: null,
    coverImageAlt: null,
    readingTimeMinutes: 1,
    isFeatured: false,
    featuredInCategory: false,
    displayOrder: 0,
    publishedAt: null,
    updatedAt: "",
  };
}

describe("home discover selection", () => {
  test("uses featured articles when any are marked", () => {
    expect(articlesForHome([article("featured")], [article("recent")]).map((item) => item.slug)).toEqual([
      "featured",
    ]);
  });

  test("falls back to the newest article when nothing is featured", () => {
    expect(articlesForHome([], [article("one"), article("two")]).map((item) => item.slug)).toEqual([
      "one",
    ]);
  });

  test("can still return more than one when a higher limit is passed", () => {
    expect(
      articlesForHome([], [article("one"), article("two")], 2).map((item) => item.slug),
    ).toEqual(["one", "two"]);
  });
});

describe("Explore library", () => {
  const leadership = { id: "1", slug: "leadership", name: "Leadership", description: "", icon: null, displayOrder: 1 };
  const help = { ...leadership, id: "2", slug: "help", name: "Alenio Help", displayOrder: 2 };
  const featured = { ...article("featured"), isFeatured: true, category: leadership, displayOrder: 1 };
  const newest = {
    ...article("team-feedback"),
    title: "Give team feedback",
    excerpt: "Make it actionable.",
    publishedAt: "2026-12-01T00:00:00Z",
    featuredInCategory: true,
    category: leadership,
  };
  const uncategorized = article("note");

  test("honors featured order without repeating the lead in latest", () => {
    const lowerPriority = { ...article("other-featured"), isFeatured: true, displayOrder: 2 };
    const result = selectExploreArticles([newest, lowerPriority, featured], "", "");
    expect(result.lead).toBe(featured);
    expect(result.curated).toBe(true);
    expect(result.latest).toEqual([newest, lowerPriority]);
  });

  test("uses the newest as a fallback and leaves no list for a one-article library", () => {
    expect(selectExploreArticles([uncategorized, newest], "", "").lead).toBe(newest);
    expect(selectExploreArticles([uncategorized], "", "")).toEqual({
      lead: uncategorized, curated: false, latest: [],
    });
  });

  test("uses a topic-specific featured article and searches within the selected topic", () => {
    expect(selectExploreArticles([featured, newest], "leadership", "").lead).toBe(newest);
    expect(selectExploreArticles([featured, newest], "leadership", "  TEAM actionable ")).toEqual({
      lead: undefined, curated: false, latest: [newest],
    });
    expect(selectExploreArticles([featured, newest], "help", "feedback").latest).toEqual([]);
  });

  test("includes featured articles in search and hides unused topics unless directly selected", () => {
    expect(selectExploreArticles([featured, newest], "", "leadership").latest).toEqual([newest, featured]);
    expect(exploreTopics([featured, newest, uncategorized], [help, leadership], "")).toEqual([leadership]);
    expect(exploreTopics([featured], [help], "help")).toEqual([leadership, help]);
  });
});
