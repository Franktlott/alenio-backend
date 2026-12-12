import { useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { AppText } from "@/components/ui";
import {
  articlesForHome,
  fetchHomeDiscoverArticles,
  type DiscoverArticleSummary,
} from "@/lib/discover";
import { discoverCardImageSource } from "@/lib/discover-topic-photos";
import { colors, space } from "@/theme";

function openExplore() {
  router.push("/discover");
}

function openArticle(slug: string) {
  router.push({ pathname: "/discover/[slug]", params: { slug } });
}

function readingLabel(minutes: number) {
  return minutes > 0 ? `${minutes} min read` : "Quick read";
}

function DiscoverPressable({
  style,
  ...props
}: Omit<PressableProps, "style"> & { style: StyleProp<ViewStyle> }) {
  const [pressed, setPressed] = useState(false);
  // NativeWind interop can drop Pressable style callbacks.
  return (
    <Pressable
      {...props}
      style={[style, pressed && styles.pressed]}
      onPressIn={(event) => {
        setPressed(true);
        props.onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        props.onPressOut?.(event);
      }}
    />
  );
}

const CARD_GAP = 12;
const PEEK = 34;
const CARD_HEIGHT = 176;
const MIN_CARD_HEIGHT = 84;
const TIGHT_PANEL_HEIGHT = 190;
const COMPACT_CARD_HEIGHT = 130;
const DOTS_HEIGHT = 7;
const MAX_ARTICLES = 5;

function ArticleCard({
  article,
  width,
  height,
}: {
  article: DiscoverArticleSummary;
  width: number;
  height: number;
}) {
  const [coverFailed, setCoverFailed] = useState(false);
  const imageSource = discoverCardImageSource(
    article.coverImageUrl,
    article.category,
    { coverFailed },
  );
  const categoryName = article.category?.name?.trim() ?? "";
  // Short slots (Duo column) swap the badge for a single meta line.
  const compact = height < COMPACT_CARD_HEIGHT;

  return (
    <DiscoverPressable
      onPress={() => openArticle(article.slug)}
      style={[styles.card, { width, height }]}
      accessibilityRole="button"
      accessibilityLabel={`${article.title}. ${readingLabel(article.readingTimeMinutes)}`}
      accessibilityHint="Read article"
      testID={`home-discover-${article.slug}`}
    >
      <Image
        source={imageSource}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        accessible={false}
        accessibilityIgnoresInvertColors
        onError={() => setCoverFailed(true)}
      />
      {/* Always-on scrim keeps white text readable on any cover photo. */}
      <LinearGradient
        colors={["rgba(15,23,42,0.3)", "rgba(15,23,42,0.62)", "rgba(15,23,42,0.9)"]}
        locations={[0, 0.3, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        style={[styles.cardContent, compact ? styles.cardContentCompact : null]}
        pointerEvents="none"
      >
        {categoryName && !compact ? (
          <View style={styles.chip}>
            <AppText variant="meta" color="#FFFFFF" style={styles.chipLabel} numberOfLines={1}>
              {categoryName}
            </AppText>
          </View>
        ) : null}
        <AppText
          variant="rowTitle"
          color="#FFFFFF"
          style={[styles.cardTitle, compact ? styles.cardTitleCompact : null]}
          numberOfLines={2}
        >
          {article.title}
        </AppText>
        <View style={styles.readTime}>
          <Clock size={13} color="rgba(255,255,255,0.9)" strokeWidth={2} />
          <AppText variant="meta" color="rgba(255,255,255,0.9)" numberOfLines={1}>
            {compact && categoryName
              ? `${categoryName} \u00B7 ${readingLabel(article.readingTimeMinutes)}`
              : readingLabel(article.readingTimeMinutes)}
          </AppText>
        </View>
      </View>
    </DiscoverPressable>
  );
}

export function HomeDiscover({
  width,
  fill = false,
}: {
  width?: number;
  /** Stretch the card to the cell when Home splits the screen evenly. */
  fill?: boolean;
}) {
  const [panelWidth, setPanelWidth] = useState(width ?? 0);
  const [index, setIndex] = useState(0);
  const [panelHeight, setPanelHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const articlesQuery = useQuery({
    queryKey: ["discover", "home"],
    queryFn: fetchHomeDiscoverArticles,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const articles = articlesQuery.data ?? [];
  const featured = articlesForHome(articles, [], MAX_ARTICLES);

  if (featured.length === 0) return null;

  const innerWidth = Math.max(0, panelWidth - PANEL_PAD * 2);
  const many = featured.length > 1;
  // Leave a sliver of the next card visible so it's clear you can swipe.
  const cardWidth = innerWidth
    ? many
      ? Math.max(200, innerWidth - PEEK)
      : innerWidth
    : 0;

  const onLayout = (event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    const nextW = Math.round(w);
    if (nextW !== panelWidth) setPanelWidth(nextW);
    if (fill) {
      const nextH = Math.round(h);
      if (nextH !== panelHeight) setPanelHeight(nextH);
    }
  };

  // When Home hands us a fixed slot (Duo / tablets), shrink the card to fit
  // instead of pushing the Insight card above us out of view.
  const dotsSpace = many ? DOTS_HEIGHT + space.sm : 0;
  const tight = fill && panelHeight > 0 && panelHeight < TIGHT_PANEL_HEIGHT;
  const cardHeight =
    fill && panelHeight > 0 && headerHeight > 0
      ? Math.min(
          CARD_HEIGHT,
          Math.max(
            MIN_CARD_HEIGHT,
            panelHeight - PANEL_PAD * 2 - headerHeight - space.sm - dotsSpace,
          ),
        )
      : CARD_HEIGHT;

  const onSettle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const step = cardWidth + CARD_GAP;
    if (step <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / step);
    setIndex(Math.min(featured.length - 1, Math.max(0, next)));
  };

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.section,
        width != null
          ? { width, maxWidth: width, alignSelf: fill ? "stretch" : "flex-start" }
          : null,
        fill ? styles.sectionFill : null,
      ]}
      testID="home-discover"
    >
      <View
        style={styles.header}
        onLayout={(e) => setHeaderHeight(Math.round(e.nativeEvent.layout.height))}
      >
        <View style={styles.headerCopy}>
          <AppText variant="sectionTitle" color="#FFFFFF" style={styles.headerTitle}>
            Explore
          </AppText>
          {!tight ? (
            <AppText variant="supporting" color="rgba(255,255,255,0.7)" style={styles.tagline} numberOfLines={1}>
              Ideas to help you lead and grow
            </AppText>
          ) : null}
        </View>
        <DiscoverPressable
          onPress={openExplore}
          style={styles.link}
          accessibilityRole="button"
          accessibilityLabel="All articles"
          hitSlop={8}
          testID="home-discover-open"
        >
          <AppText variant="meta" color="#FFFFFF" style={styles.linkLabel} numberOfLines={1}>
            All articles
          </AppText>
          <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.2} />
        </DiscoverPressable>
      </View>

      {cardWidth > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={cardWidth + CARD_GAP}
          snapToAlignment="start"
          disableIntervalMomentum
          scrollEnabled={many}
          onMomentumScrollEnd={onSettle}
          contentContainerStyle={styles.track}
          style={styles.trackScroll}
          testID="home-discover-carousel"
        >
          {featured.map((article) => (
            <ArticleCard
              key={`${article.slug}:${article.coverImageUrl ?? ""}`}
              article={article}
              width={cardWidth}
              height={cardHeight}
            />
          ))}
        </ScrollView>
      ) : (
        <View style={{ height: cardHeight }} />
      )}

      {many ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {featured.map((article, i) => (
            <View
              key={article.slug}
              style={[styles.dot, i === index ? styles.dotActive : null]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const PANEL_PAD = 14;

const styles = StyleSheet.create({
  section: {
    alignSelf: "stretch",
    alignItems: "stretch",
    width: "100%",
    maxWidth: "100%",
    flexGrow: 0,
    flexShrink: 0,
    gap: space.sm,
    padding: PANEL_PAD,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: "#2A2350",
  },
  sectionFill: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerTitle: {
    fontWeight: "800",
  },
  tagline: {
    fontSize: 13,
    lineHeight: 18,
  },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  linkLabel: {
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.92,
  },
  trackScroll: {
    marginHorizontal: -PANEL_PAD,
  },
  track: {
    paddingHorizontal: PANEL_PAD,
    gap: CARD_GAP,
  },
  card: {
    borderRadius: 18,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  cardContent: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 8,
    alignItems: "flex-start",
  },
  cardContentCompact: {
    paddingBottom: 10,
    gap: 4,
  },
  cardTitleCompact: {
    fontSize: 17,
    lineHeight: 22,
  },
  chip: {
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    maxWidth: "100%",
  },
  chipLabel: {
    fontWeight: "600",
    fontSize: 11,
  },
  cardTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  readTime: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dots: {
    flexDirection: "row",
    alignSelf: "center",
    alignItems: "center",
    gap: 6,
    paddingTop: 2,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  dotActive: {
    width: 14,
    backgroundColor: "rgba(255,255,255,0.75)",
  },
});
