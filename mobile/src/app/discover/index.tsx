import { useEffect, useMemo, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { ArrowRight, ChevronLeft, ChevronRight, Search, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, EmptyState } from "@/components/ui";
import { useStatusClusterInset } from "@/lib/adaptive-layout";
import { fetchDiscoverArticles, fetchDiscoverCategories, type DiscoverArticleSummary } from "@/lib/discover";
import { exploreTopics, selectExploreArticles } from "@/lib/discover-explore";
import { discoverCardImageSource } from "@/lib/discover-topic-photos";
import { colors, palette, radii, space } from "@/theme";

const MAX_CONTENT_WIDTH = 1040;
const CANVAS = "#FAF9FC";
const EDITORIAL_FONT = Platform.select({ ios: "Georgia", android: "serif", web: "Georgia" });

function openArticle(slug: string) {
  router.push({ pathname: "/discover/[slug]", params: { slug } });
}

function ArticleImage({ article }: { article: DiscoverArticleSummary }) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      source={discoverCardImageSource(article.coverImageUrl, article.category, { coverFailed: failed })}
      style={styles.image}
      resizeMode="cover"
      onError={() => setFailed(true)}
      accessible={false}
      accessibilityIgnoresInvertColors
    />
  );
}

function LeadArticle({
  article,
  curated,
  wide,
}: {
  article: DiscoverArticleSummary;
  curated: boolean;
  wide: boolean;
}) {
  const meta = [article.category?.name, article.readingTimeMinutes > 0 ? `${article.readingTimeMinutes} min read` : null]
    .filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={() => openArticle(article.slug)}
      style={[styles.lead, wide && styles.leadWide]}
      accessibilityRole="button"
      accessibilityLabel={article.title}
      accessibilityHint="Read article"
      testID="discover-featured-article"
    >
      <View style={[styles.leadCopy, wide && styles.leadCopyWide]}>
        <View style={styles.leadMeta}>
          <AppText variant="meta" color={colors.brand} style={styles.kicker}>
            {curated ? "FEATURED" : "LATEST"}
          </AppText>
          {meta ? <AppText variant="meta" color={palette.inkSecondary}>{meta}</AppText> : null}
        </View>
        <AppText variant="pageTitle" style={[styles.leadTitle, wide && styles.leadTitleWide]} numberOfLines={3}>
          {article.title}
        </AppText>
        {article.excerpt ? (
          <AppText variant="body" color={palette.inkSecondary} style={styles.excerpt} numberOfLines={3}>
            {article.excerpt}
          </AppText>
        ) : null}
        <View style={styles.readAction}>
          <AppText variant="supporting" color={colors.brand} style={styles.actionText}>Read article</AppText>
          <ArrowRight size={15} color={colors.brand} strokeWidth={2} />
        </View>
      </View>
      <View style={[styles.leadArt, wide ? styles.leadArtWide : styles.leadArtStacked]}>
        <ArticleImage key={article.coverImageUrl ?? ""} article={article} />
      </View>
    </Pressable>
  );
}

function ArticleRow({ article, wide }: { article: DiscoverArticleSummary; wide: boolean }) {
  const time = article.readingTimeMinutes > 0 ? `${article.readingTimeMinutes} min read` : "";
  return (
    <Pressable
      onPress={() => openArticle(article.slug)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={time ? `${article.title}, ${time}` : article.title}
      testID={`discover-row-${article.slug}`}
    >
      <View style={styles.thumb}>
        <ArticleImage key={article.coverImageUrl ?? ""} article={article} />
      </View>
      <View style={styles.rowCopy}>
        {article.category ? (
          <AppText variant="meta" color={colors.brand} numberOfLines={1}>{article.category.name}</AppText>
        ) : null}
        <AppText variant="rowTitle" numberOfLines={2}>{article.title}</AppText>
        {!wide && time ? <AppText variant="meta" color={palette.inkSecondary}>{time}</AppText> : null}
      </View>
      {wide && time ? <AppText variant="meta" color={palette.inkSecondary}>{time}</AppText> : null}
      <ChevronRight size={16} color={colors.textSecondary} strokeWidth={1.8} />
    </Pressable>
  );
}

function TopicChip({ label, selected, onPress, testID }: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={testID}
    >
      <AppText variant="supporting" color={selected ? colors.brand : palette.inkSecondary} style={selected && styles.actionText}>
        {label}
      </AppText>
    </Pressable>
  );
}

export default function DiscoverIndexScreen() {
  const insets = useSafeAreaInsets();
  const cluster = useStatusClusterInset({ fullScreen: true });
  const { width, fontScale } = useWindowDimensions();
  const padLeft = Math.max(insets.left, cluster.left) + space.lg;
  const padRight = Math.max(insets.right, cluster.right) + space.lg;
  const contentWidth = Math.min(MAX_CONTENT_WIDTH, width - padLeft - padRight);
  const wide = contentWidth >= 600 && fontScale <= 1.35;
  const { topic: topicParam } = useLocalSearchParams<{ topic?: string }>();
  const topicFromRoute = typeof topicParam === "string" ? topicParam : "";
  const [topic, setTopic] = useState(topicFromRoute);
  const [query, setQuery] = useState("");
  const term = query.trim();

  useEffect(() => setTopic(topicFromRoute), [topicFromRoute]);

  const articlesQuery = useQuery({ queryKey: ["discover", "all"], queryFn: fetchDiscoverArticles });
  const categoriesQuery = useQuery({ queryKey: ["discover", "categories"], queryFn: fetchDiscoverCategories });
  const topics = useMemo(
    () => exploreTopics(articlesQuery.data ?? [], categoriesQuery.data ?? [], topic),
    [articlesQuery.data, categoriesQuery.data, topic],
  );
  const { lead, curated, latest } = useMemo(
    () => selectExploreArticles(articlesQuery.data ?? [], topic, term),
    [articlesQuery.data, topic, term],
  );
  const activeTopic = topics.find((item) => item.slug === topic);
  const clearFilters = () => {
    setQuery("");
    setTopic("");
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
      keyboardShouldPersistTaps="handled"
      testID="discover-page"
    >
      <View style={{ paddingLeft: padLeft, paddingRight: padRight, paddingTop: insets.top }}>
        <LinearGradient colors={["#F3EFFA", CANVAS]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.column}>
          <Pressable
            onPress={() => router.canGoBack() ? router.back() : router.replace("/(app)/home")}
            style={styles.back}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            testID="discover-back"
          >
            <ChevronLeft size={16} color={colors.brand} strokeWidth={2} />
            <AppText variant="supporting" color={colors.brand} style={styles.actionText}>Home</AppText>
          </Pressable>
          <AppText accessibilityRole="header" variant="pageTitle" style={wide ? styles.pageTitleWide : undefined}>Explore</AppText>
          <AppText variant="body" color={palette.inkSecondary} style={styles.subtitle}>
            Practical ideas for better work.
          </AppText>
          <View style={styles.searchField}>
            <Search size={17} color={colors.textSecondary} strokeWidth={1.8} />
            <TextInput
              accessibilityLabel="Search articles and topics"
              placeholder="Search articles and topics"
              placeholderTextColor={colors.textSecondary}
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
              testID="discover-search"
            />
            {query ? (
              <Pressable
                onPress={() => setQuery("")}
                hitSlop={6}
                style={styles.clear}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <X size={16} color={colors.textSecondary} strokeWidth={2} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <View style={{ paddingLeft: padLeft, paddingRight: padRight }}>
        <View style={[styles.column, styles.body]}>
          {topics.length > 1 || topic || (term && topics.length > 0) ? (
            <ScrollView
              horizontal
              directionalLockEnabled
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.topics}
              testID="discover-topic-filters"
            >
              <TopicChip label="All topics" selected={!topic} onPress={() => setTopic("")} testID="discover-remove-all-filters" />
              {topics.map((item) => (
                <TopicChip key={item.id} label={item.name} selected={item.slug === topic} onPress={() => setTopic(item.slug)} testID={`discover-topic-tile-${item.slug}`} />
              ))}
            </ScrollView>
          ) : null}
          {articlesQuery.isPending ? (
            <AppText variant="supporting" color={palette.inkSecondary} accessibilityLiveRegion="polite">Loading articles…</AppText>
          ) : articlesQuery.isError && !articlesQuery.data ? (
            <EmptyState title="Couldn’t load articles" body="Try again to reload Explore." actionLabel="Try again" onAction={() => void articlesQuery.refetch()} testID="discover-error" />
          ) : !lead && latest.length === 0 ? (
            <EmptyState
              title={term ? "No matching articles" : activeTopic ? `No articles in ${activeTopic.name} yet` : "No published articles yet"}
              actionLabel={term || topic ? "Clear filters" : undefined}
              onAction={term || topic ? clearFilters : undefined}
              testID="discover-empty"
            />
          ) : (
            <>
              {lead ? <LeadArticle key={lead.id} article={lead} curated={curated} wide={wide} /> : null}
              {latest.length > 0 ? (
                <View style={styles.latest} testID="discover-latest">
                  <AppText accessibilityRole="header" variant="sectionTitle" style={styles.latestTitle}>
                    {term ? "Search results" : activeTopic ? `Latest in ${activeTopic.name}` : "Latest articles"}
                  </AppText>
                  {latest.map((article) => <ArticleRow key={article.id} article={article} wide={wide} />)}
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CANVAS },
  column: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center" },
  back: { flexDirection: "row", gap: 3, alignItems: "center", alignSelf: "flex-start", minHeight: 44 },
  actionText: { fontWeight: "700" },
  pageTitleWide: { fontSize: 36, lineHeight: 42 },
  subtitle: { marginTop: space.xs, marginBottom: space.md },
  searchField: {
    flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md, paddingRight: space.sm,
    minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.md, backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: space.sm, fontSize: 15, color: colors.textPrimary },
  clear: { width: 32, minHeight: 36, alignItems: "center", justifyContent: "center" },
  body: { paddingTop: space.md, gap: space.lg },
  topics: { alignItems: "center", gap: space.sm },
  chip: {
    justifyContent: "center", minHeight: 34, paddingHorizontal: space.md, paddingVertical: space.xs,
    borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.full, backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.surfaceTint, backgroundColor: colors.surfaceTint },
  lead: {
    gap: space.md, padding: space.sm, borderWidth: 1, borderColor: colors.borderStrong,
    borderRadius: radii.sheet, backgroundColor: colors.surface,
  },
  leadWide: { flexDirection: "row" },
  leadCopy: { minWidth: 0, justifyContent: "center", gap: space.sm, padding: space.md },
  leadCopyWide: { flex: 1, paddingHorizontal: space.lg, paddingVertical: space.lg },
  leadMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: 2 },
  kicker: { letterSpacing: 0.8 },
  leadTitle: { fontFamily: EDITORIAL_FONT, fontWeight: "400", fontSize: 27, lineHeight: 32 },
  leadTitleWide: { fontSize: 34, lineHeight: 40 },
  excerpt: { maxWidth: 390 },
  readAction: { flexDirection: "row", alignItems: "center", gap: space.xs, marginTop: space.xs },
  leadArt: { borderRadius: radii.lg, backgroundColor: colors.surfaceSecondary, overflow: "hidden" },
  leadArtWide: { width: "43%", minHeight: 190 },
  leadArtStacked: { aspectRatio: 2 },
  image: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  latest: { gap: 0 },
  latestTitle: { paddingBottom: space.sm },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderStrong,
    flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm,
  },
  thumb: { width: 64, height: 48, borderRadius: radii.sm, overflow: "hidden", backgroundColor: colors.surfaceSecondary },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
});
