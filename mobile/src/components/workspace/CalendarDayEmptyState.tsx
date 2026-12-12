import { CalendarDays, Plus } from "lucide-react-native";
import { Text, useColorScheme, View } from "react-native";
import { Button } from "@/components/ui";
import { calendarChrome, calendarStyles } from "./calendar-chrome";
import { overviewChrome, overviewType } from "./workspace-ui";

type Props = {
  dayLabel?: string;
  onAdd?: () => void;
  card?: boolean;
  testID?: string;
};

/** Calm empty state for the selected calendar day. */
export function CalendarDayEmptyState({
  onAdd,
  card = false,
  testID = "calendar-day-empty-state",
}: Props) {
  const chrome = calendarChrome(useColorScheme() === "dark");
  return (
    <View
      testID={testID}
      style={[
        {
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          paddingVertical: 20,
          paddingHorizontal: overviewChrome.bodyPad,
        },
        card
          ? [calendarStyles.card, { backgroundColor: chrome.surface, borderColor: chrome.border }]
          : { flex: 1, minHeight: 72, paddingVertical: 8 },
      ]}
    >
      <View style={[calendarStyles.tile, { backgroundColor: chrome.tile }]}>
        <CalendarDays size={16} color={chrome.plum} />
      </View>
      <View style={{ alignItems: "center", gap: 3, maxWidth: 280 }}>
        <Text style={{ ...overviewType.rowTitle, fontWeight: "600", color: chrome.ink, textAlign: "center" }}>
          Nothing scheduled
        </Text>
        <Text style={{ ...overviewType.supporting, color: chrome.secondary, textAlign: "center" }}>
          No events or tasks due this day.
        </Text>
      </View>
      {onAdd ? (
        <Button
          variant="soft"
          size="sm"
          label="Add event"
          icon={<Plus size={13} color={chrome.accent} strokeWidth={2.6} />}
          onPress={onAdd}
          testID={`${testID}-action`}
          style={[calendarStyles.action, { alignSelf: "center", backgroundColor: chrome.selected }]}
        >
          <Text style={{ ...overviewType.supporting, fontWeight: "600", color: chrome.accent }}>
            Add event
          </Text>
        </Button>
      ) : null}
    </View>
  );
}
