import { type ReactNode } from "react";
import { Bell, Building2, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, Info } from "lucide-react-native";
import { CheckInIcon } from "@/components/icons/CheckInIcon";
import { StyleSheet, View } from "react-native";
import { AlenioList, AlenioListRow, AppText, Card } from "@/components/ui";
import { AssignedTaskKindIcon } from "@/components/schedule/ScheduleKindIcon";
import { palette } from "@/theme";

export type LeaderBriefingTaskKind = "assigned" | "workspace" | "reminder";

export type WorkspaceOverviewLeaderBriefingProps = {
  overdue?: {
    count: number;
    oldestLabel?: string;
    /** Distinct task kinds in the overdue set, Calendar pulse order. */
    kinds?: LeaderBriefingTaskKind[];
    onPress: () => void;
  };
  checkIns?: { count: number; detail?: string; onPress: () => void };
  upcoming?: { title: string; detail: string; onPress: () => void };
  attentionAvailable: boolean;
  calendarAvailable: boolean;
  onOpenCalendar: () => void;
  onOpenGuidedWalks?: () => void;
};

/** Same marks and ink as the Calendar pulse / schedule rail. */
const TASK_INK = "#475569";
const EVENT_INK = "#2563EB";
const CHECK_IN_INK = "#059669";
const CLEAR_INK = "#059669";
const NEUTRAL_INK = "#64748B";
const WALKS_INK = "#6d28d9";
const MARK_SIZE = 16;
const STACK_STEP = 9;

type RowProps = {
  mark: ReactNode;
  title: string;
  detail?: string;
  destination?: "Tasks" | "Members" | "Calendar";
  onPress?: () => void;
  testID: string;
};

function TaskKindMark({ kind }: { kind: LeaderBriefingTaskKind }) {
  if (kind === "assigned") {
    return <AssignedTaskKindIcon size={MARK_SIZE} color={TASK_INK} />;
  }
  if (kind === "workspace") {
    return <Building2 size={MARK_SIZE} color={TASK_INK} strokeWidth={2.4} />;
  }
  return <Bell size={MARK_SIZE} color={TASK_INK} strokeWidth={2.4} />;
}

/** One mark, or overlapping marks when overdue spans more than one task type. */
function OverdueKindMarks({ kinds }: { kinds?: LeaderBriefingTaskKind[] }) {
  const marks = kinds && kinds.length > 0 ? kinds : (["assigned"] as LeaderBriefingTaskKind[]);
  if (marks.length === 1) {
    return (
      <View style={styles.mark}>
        <TaskKindMark kind={marks[0]!} />
      </View>
    );
  }

  const width = MARK_SIZE + STACK_STEP * (marks.length - 1);
  return (
    <View style={[styles.markStack, { width }]} accessibilityElementsHidden>
      {marks.map((kind, index) => (
        <View
          key={kind}
          style={[
            styles.stackedMark,
            {
              left: index * STACK_STEP,
              zIndex: marks.length - index,
            },
          ]}
        >
          <TaskKindMark kind={kind} />
        </View>
      ))}
    </View>
  );
}

function BriefingRow({
  mark,
  title,
  detail,
  destination,
  onPress,
  testID,
}: RowProps) {
  return (
    <AlenioListRow
      style={styles.row}
      leading={mark}
      title={<AppText variant="rowTitle" numberOfLines={2}>{title}</AppText>}
      subtitle={detail ? <AppText variant="supporting" numberOfLines={2}>{detail}</AppText> : undefined}
      trailing={destination || onPress ? (
        <View style={styles.destination}>
          {destination ? (
            <AppText variant="meta" color={palette.inkSecondary}>{destination}</AppText>
          ) : null}
          <ChevronRight size={15} color={palette.inkMuted} />
        </View>
      ) : undefined}
      onPress={onPress}
      accessibilityLabel={onPress ? [title, detail, destination].filter(Boolean).join(", ") : undefined}
      testID={testID}
    />
  );
}

export function WorkspaceOverviewLeaderBriefing({
  overdue,
  checkIns,
  upcoming,
  attentionAvailable,
  calendarAvailable,
  onOpenCalendar,
  onOpenGuidedWalks,
  section,
}: WorkspaceOverviewLeaderBriefingProps & { section?: "attention" | "calendar" }) {
  const overdueItem = overdue && overdue.count > 0 ? overdue : undefined;
  const checkInItem = checkIns && checkIns.count > 0 ? checkIns : undefined;
  const hasAttentionItems = !!(overdueItem || checkInItem);

  return (
    <>
      {section !== "calendar" ? (
        <Card style={styles.card} testID="workspace-overview-leader-attention">
          <AppText variant="sectionTitle" accessibilityRole="header">Needs your attention</AppText>
          <AlenioList card={false}>
            {overdueItem ? (
              <BriefingRow
                mark={<OverdueKindMarks kinds={overdueItem.kinds} />}
                title={`${overdueItem.count} overdue ${overdueItem.count === 1 ? "task" : "tasks"}`}
                detail={overdueItem.oldestLabel}
                destination="Tasks"
                onPress={overdueItem.onPress}
                testID="workspace-overview-leader-overdue"
              />
            ) : null}
            {checkInItem ? (
              <BriefingRow
                mark={
                  <View style={styles.mark}>
                    <CheckInIcon size={MARK_SIZE} color={CHECK_IN_INK} strokeWidth={2.4} />
                  </View>
                }
                title={`${checkInItem.count} ${checkInItem.count === 1 ? "check-in" : "check-ins"} to schedule`}
                detail={checkInItem.detail}
                destination="Members"
                onPress={checkInItem.onPress}
                testID="workspace-overview-leader-check-ins"
              />
            ) : null}
            {!attentionAvailable ? (
              <BriefingRow
                mark={
                  <View style={styles.mark}>
                    <Info size={MARK_SIZE} color={NEUTRAL_INK} strokeWidth={2.4} />
                  </View>
                }
                title={hasAttentionItems ? "Some attention items are unavailable" : "Attention items unavailable"}
                testID="workspace-overview-leader-attention-unavailable"
              />
            ) : !hasAttentionItems ? (
              <BriefingRow
                mark={
                  <View style={styles.mark}>
                    <CheckCircle2 size={MARK_SIZE} color={CLEAR_INK} strokeWidth={2.4} />
                  </View>
                }
                title="You’re all caught up"
                detail="Nothing needs attention right now."
                testID="workspace-overview-leader-attention-clear"
              />
            ) : null}
          </AlenioList>
        </Card>
      ) : null}
      {section !== "attention" ? (
        <>
          <Card style={styles.card} testID="workspace-overview-leader-coming-up">
            <AppText variant="sectionTitle" accessibilityRole="header">Coming up</AppText>
            {upcoming ? (
              <BriefingRow
                mark={
                  <View style={styles.mark}>
                    <CalendarDays size={MARK_SIZE} color={EVENT_INK} strokeWidth={2.4} />
                  </View>
                }
                title={upcoming.title}
                detail={upcoming.detail}
                destination="Calendar"
                onPress={upcoming.onPress}
                testID="workspace-overview-leader-upcoming"
              />
            ) : (
              <BriefingRow
                mark={
                  <View style={styles.mark}>
                    <CalendarDays size={MARK_SIZE} color={EVENT_INK} strokeWidth={2.4} />
                  </View>
                }
                title={calendarAvailable ? "No upcoming events" : "Upcoming events unavailable"}
                destination="Calendar"
                onPress={onOpenCalendar}
                testID={calendarAvailable ? "workspace-overview-leader-calendar-empty" : "workspace-overview-leader-calendar-unavailable"}
              />
            )}
          </Card>
          {onOpenGuidedWalks ? (
            <Card style={styles.card} testID="workspace-overview-guided-walks">
              <AppText variant="sectionTitle" accessibilityRole="header">Guided Walks</AppText>
              <BriefingRow
                mark={
                  <View style={styles.mark}>
                    <ClipboardList size={MARK_SIZE} color={WALKS_INK} strokeWidth={2.4} />
                  </View>
                }
                title="Run store walks"
                detail="Assess, observe, and improve"
                onPress={onOpenGuidedWalks}
                testID="workspace-overview-open-guided-walks"
              />
            </Card>
          ) : null}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, paddingTop: 12, paddingBottom: 4, gap: 2 },
  row: { minHeight: 48 },
  mark: { width: MARK_SIZE, height: MARK_SIZE, alignItems: "center", justifyContent: "center" },
  markStack: {
    height: MARK_SIZE,
    position: "relative",
  },
  stackedMark: {
    position: "absolute",
    top: 0,
    width: MARK_SIZE,
    height: MARK_SIZE,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 4,
  },
  destination: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
});
