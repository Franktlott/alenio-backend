import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { CalendarDays, Info, X } from "lucide-react-native";
import {
  AlenioBottomSheet,
  AlenioSheetCard,
} from "@/components/AlenioBottomSheet";
import type { USFederalHoliday } from "@/lib/us-federal-holidays";
import { colors } from "@/theme";

const ART = {
  newYear: require("@/assets/holidays/new-year-hero.png"),
  mlk: require("@/assets/holidays/mlk-day-hero.png"),
  presidents: require("@/assets/holidays/presidents-day-hero.png"),
  memorial: require("@/assets/holidays/memorial-day-hero.png"),
  juneteenth: require("@/assets/holidays/juneteenth-hero.png"),
  independence: require("@/assets/holidays/independence-day-hero.png"),
  labor: require("@/assets/holidays/labor-day-hero.png"),
  columbus: require("@/assets/holidays/columbus-day-hero.png"),
  veterans: require("@/assets/holidays/veterans-day-hero.png"),
  thanksgiving: require("@/assets/holidays/thanksgiving-hero.png"),
  christmas: require("@/assets/holidays/christmas-hero.png"),
} as const;

type HolidayPresentation = {
  art: (typeof ART)[keyof typeof ART];
  accent: string;
  soft: string;
  border: string;
  description: string;
};

function presentation(name: string): HolidayPresentation {
  const value = name.toLowerCase();
  if (value.includes("new year")) {
    return {
      art: ART.newYear,
      accent: "#6D28D9",
      soft: "#F7F5FF",
      border: "#DDD6FE",
      description:
        "New Year’s Day marks the first day of the new calendar year.",
    };
  }
  if (value.includes("mlk") || value.includes("martin luther")) {
    return {
      art: ART.mlk,
      accent: "#A16207",
      soft: "#FFFBEB",
      border: "#FDE68A",
      description:
        "Martin Luther King Jr. Day honors the civil rights leader’s life, service, and enduring call for equality.",
    };
  }
  if (value.includes("president")) {
    return {
      art: ART.presidents,
      accent: "#475569",
      soft: "#F8FAFC",
      border: "#CBD5E1",
      description:
        "Presidents’ Day is a federal observance associated with George Washington and the nation’s presidents.",
    };
  }
  if (value.includes("memorial")) {
    return {
      art: ART.memorial,
      accent: "#375A7F",
      soft: "#F5F8FC",
      border: "#C9D7EA",
      description:
        "Memorial Day honors members of the U.S. armed forces who died while serving.",
    };
  }
  if (value.includes("juneteenth")) {
    return {
      art: ART.juneteenth,
      accent: "#9A4A21",
      soft: "#FFF8F1",
      border: "#F5CBA7",
      description:
        "Juneteenth commemorates the end of slavery in the United States and celebrates freedom.",
    };
  }
  if (value.includes("independence")) {
    return {
      art: ART.independence,
      accent: "#315E8A",
      soft: "#F5F8FC",
      border: "#C9D7EA",
      description:
        "Independence Day commemorates the adoption of the Declaration of Independence on July 4, 1776.",
    };
  }
  if (value.includes("labor")) {
    return {
      art: ART.labor,
      accent: "#5F625A",
      soft: "#F7F7F5",
      border: "#D7D7D0",
      description:
        "Labor Day recognizes the contributions and achievements of American workers.",
    };
  }
  if (value.includes("columbus") || value.includes("indigenous peoples")) {
    return {
      art: ART.columbus,
      accent: "#3F6F5D",
      soft: "#F5FAF8",
      border: "#C6DED4",
      description:
        "This federal holiday is observed on the second Monday in October. Many communities also observe Indigenous Peoples’ Day.",
    };
  }
  if (value.includes("veteran")) {
    return {
      art: ART.veterans,
      accent: "#586B3F",
      soft: "#F7F8F5",
      border: "#D2D8C2",
      description:
        "Veterans Day honors all who have served in the United States armed forces.",
    };
  }
  if (value.includes("thanksgiving")) {
    return {
      art: ART.thanksgiving,
      accent: "#9A5B24",
      soft: "#FFF8F0",
      border: "#F2CEAA",
      description:
        "Thanksgiving is a national holiday centered on gratitude, gathering, and shared traditions.",
    };
  }
  return {
    art: ART.christmas,
    accent: "#39734B",
    soft: "#F4FAF6",
    border: "#BFDDC8",
    description:
      "Christmas Day is a federal holiday observed on December 25.",
  };
}

type Props = {
  visible: boolean;
  holiday: USFederalHoliday | null;
  embedded?: boolean;
  onClose: () => void;
};

export function HolidayDetailSheet({
  visible,
  holiday,
  embedded = false,
  onClose,
}: Props) {
  if (!holiday) return null;
  if (!visible && !embedded) return null;
  const theme = presentation(holiday.name);
  const date = holiday.date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const body = (
    <>
      <View
        style={[
          styles.hero,
          { borderColor: theme.border, backgroundColor: theme.soft },
        ]}
      >
        <Image
          source={theme.art}
          style={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel={`${holiday.name} illustration`}
          accessibilityIgnoresInvertColors
        />
        <LinearGradient
          pointerEvents="none"
          colors={[
            "rgba(11, 18, 22, 0.70)",
            "rgba(11, 18, 22, 0.10)",
            "rgba(11, 18, 22, 0.48)",
          ]}
          locations={[0, 0.58, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroCopy}>
          <View style={styles.allDayPill}>
            <Text style={[styles.allDayPillText, { color: theme.accent }]}>
              All Day
            </Text>
          </View>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {holiday.name}
          </Text>
          <Text style={styles.heroSubtitle}>Holiday</Text>
        </View>
        <View
          pointerEvents="none"
          style={[styles.heroAccent, { backgroundColor: theme.accent }]}
        />
      </View>

      <View style={styles.dateRow}>
        <View style={[styles.dateIcon, { backgroundColor: theme.soft }]}>
          <CalendarDays size={16} color={theme.accent} strokeWidth={2.2} />
        </View>
        <View style={styles.dateCopy}>
          <Text style={styles.label}>DATE</Text>
          <Text style={styles.date}>{date}</Text>
          <Text style={[styles.allDay, { color: theme.accent }]}>All day</Text>
        </View>
      </View>

      <AlenioSheetCard compact tint="slate">
        <Text style={styles.description}>{theme.description}</Text>
      </AlenioSheetCard>

      <View
        style={[
          styles.note,
          { borderColor: theme.border, backgroundColor: "#FFFFFF" },
        ]}
      >
        <Info size={15} color={theme.accent} strokeWidth={2} />
        <Text style={styles.noteText}>
          Team availability and operating hours may differ. Check your
          workspace schedule for coverage.
        </Text>
      </View>
    </>
  );

  if (embedded) {
    return (
      <View
        style={[styles.pane, { backgroundColor: theme.soft }]}
        testID="workspace-holiday-detail"
      >
        <View style={styles.paneHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.paneTitle}>Holiday details</Text>
            <Text style={styles.paneSubtitle}>Federal holiday</Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.iconBtn}
          >
            <X size={18} color="#64748B" strokeWidth={2.25} />
          </Pressable>
        </View>
        <ScrollView
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={styles.paneBody}
          showsVerticalScrollIndicator={false}
        >
          {body}
        </ScrollView>
      </View>
    );
  }

  return (
    <AlenioBottomSheet
      visible={visible}
      title="Holiday details"
      subtitle="Federal holiday"
      onClose={onClose}
      compact
      showCloseButton
      bodyHeightRatio={0.55}
      testID="workspace-holiday-detail"
      sheetStyle={{ backgroundColor: theme.soft }}
    >
      {body}
    </AlenioBottomSheet>
  );
}

const styles = StyleSheet.create({
  pane: {
    flex: 1,
    minHeight: 0,
  },
  paneHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  paneTitle: {
    fontSize: 17,
    lineHeight: 21,
    fontWeight: "800",
    color: colors.textPrimary,
    letterSpacing: -0.35,
  },
  paneSubtitle: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
    color: colors.textMuted,
  },
  paneBody: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 18,
    gap: 10,
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  hero: {
    height: 174,
    overflow: "hidden",
    borderRadius: 16,
    borderWidth: 1,
  },
  heroImage: {
    width: "100%",
    height: "100%",
  },
  heroAccent: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
  },
  heroCopy: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    alignItems: "flex-start",
  },
  allDayPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.93)",
  },
  allDayPillText: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "800",
  },
  heroTitle: {
    marginTop: 6,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.45,
  },
  heroSubtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.76)",
  },
  dateRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  dateIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  dateCopy: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: "800",
    color: colors.textMuted,
    letterSpacing: 0.6,
  },
  date: {
    marginTop: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  allDay: {
    marginTop: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
  },
  description: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  note: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 11,
    borderRadius: 13,
    borderWidth: 1,
  },
  noteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
});
