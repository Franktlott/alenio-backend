import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import type { Task } from "@/lib/types";
import { TaskRow } from "./TaskRow";
import { TasksEmptyState } from "./TasksEmptyState";
import { colors, radii, space } from "@/theme";
import { overviewChrome, overviewType } from "./workspace-ui";
import type { WorkspaceColors } from "./workspace-colors";

function SkeletonRow({ theme }: { theme: WorkspaceColors }) {
  return (
    <View
      style={{
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.divider,
      }}
    >
      <View
        style={{
          height: 8,
          width: "62%",
          backgroundColor: theme.track,
          borderRadius: 4,
          marginBottom: 4,
        }}
      />
      <View
        style={{
          height: 7,
          width: "40%",
          backgroundColor: theme.divider,
          borderRadius: 4,
        }}
      />
    </View>
  );
}

export type TaskListSection = {
  id: string;
  title: string;
  hideHeading?: boolean;
  titleColor?: string;
  tasks: Task[];
  totalCount?: number;
  onShowAll?: () => void;
};

type Props = {
  tasks?: Task[];
  sections?: TaskListSection[];
  loading: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  /** @deprecated Completion is only from the task detail screen. */
  onToggle?: (task: Task) => void;
  onPress: (task: Task) => void;
  onLongPress?: (task: Task) => void;
  onAssigneesPress?: (task: Task) => void;
  currentUserId?: string | null;
  /** The task open in the detail pane, so the list shows where it came from. */
  selectedTaskId?: string | null;
  theme: WorkspaceColors;
  compactRows?: boolean;
  emptyTitle: string;
  emptyAccentTitle?: string;
  emptySubtitle?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  /** First-run blank list, with the illustrated welcome. */
  emptyWelcome?: boolean;
  footer?: React.ReactNode;
  /** Each section sits in its own raised card. Off when the list is already inside one. */
  raisedSections?: boolean;
};

function renderTaskRows(
  tasks: Task[],
  onPress: (task: Task) => void,
  theme: WorkspaceColors,
  compactRows: boolean,
  onLongPress?: (task: Task) => void,
  onAssigneesPress?: (task: Task) => void,
  currentUserId?: string | null,
  selectedTaskId?: string | null,
) {
  return (
    <View>
      {tasks.map((task, index) => (
        <TaskRow
          key={task.id}
          task={task}
          isFirst={index === 0}
          isLast={index === tasks.length - 1}
          selected={task.id === selectedTaskId}
          currentUserId={currentUserId}
          compact={compactRows}
          listTheme={theme}
          onPress={() => onPress(task)}
          onLongPress={onLongPress ? () => onLongPress(task) : undefined}
          onAssigneesPress={
            onAssigneesPress ? () => onAssigneesPress(task) : undefined
          }
        />
      ))}
    </View>
  );
}

export function TaskListCard({
  tasks = [],
  sections,
  loading,
  loadError,
  onRetry,
  onPress,
  onLongPress,
  onAssigneesPress,
  currentUserId,
  selectedTaskId,
  theme,
  compactRows = false,
  emptyTitle,
  emptyAccentTitle,
  emptySubtitle,
  emptyActionLabel,
  onEmptyAction,
  emptyWelcome = false,
  footer,
  raisedSections: _raisedSections = false,
}: Props) {
  const sectionList =
    sections?.filter((s) => s.tasks.length > 0) ?? null;
  const taskCount = sectionList
    ? sectionList.reduce((sum, s) => sum + s.tasks.length, 0)
    : tasks.length;

  // All clear: prefer the full empty state over a lonely "Today / 0" shell.
  if (!loading && !loadError && taskCount === 0) {
    return (
      <View style={{ width: "100%", flexGrow: 1, minHeight: 320 }}>
        <TasksEmptyState
          title={emptyTitle}
          accentTitle={emptyAccentTitle}
          subtitle={emptySubtitle}
          actionLabel={emptyActionLabel}
          onAction={onEmptyAction}
          welcome={emptyWelcome}
          theme={theme}
        />
        {footer}
      </View>
    );
  }

  return (
    <View
      style={
        sectionList
          ? { width: "100%", gap: 4 }
          : {
              width: "100%",
              ...(loading || loadError ? { minHeight: 72 } : {}),
            }
      }
    >
      {loading ? (
        <>
          <SkeletonRow theme={theme} />
          <SkeletonRow theme={theme} />
          <SkeletonRow theme={theme} />
        </>
      ) : loadError ? (
        <View style={{ alignItems: "center", padding: space.xl }}>
          <Text style={{ ...overviewType.rowTitle, color: theme.ink, marginBottom: 6 }}>
            Couldn't load tasks
          </Text>
          <Text
            style={{
              ...overviewType.supporting,
              color: theme.secondary,
              textAlign: "center",
              marginBottom: 12,
            }}
          >
            {loadError}
          </Text>
          {onRetry ? (
            <Pressable
              onPress={onRetry}
              style={{
                backgroundColor: theme.soft,
                borderRadius: radii.md,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: theme.accent, fontWeight: "600" }}>
                Try again
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : sectionList ? (
        sectionList.map((section, index) => {
          const showAll = section.onShowAll ? (
            <Pressable
              onPress={section.onShowAll}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Show all ${section.title.toLowerCase()} tasks`}
              testID={`task-section-show-all-${section.id}`}
            >
              <Text style={{ ...overviewType.supporting, fontWeight: "600", color: theme.accent }}>
                Show all
              </Text>
            </Pressable>
          ) : null;
          return (
            <View key={section.id} style={{ gap: 2 }}>
              {!section.hideHeading ? (
                <View
                  style={{
                    paddingHorizontal: overviewChrome.headerPadH + 4,
                    paddingTop: index === 0 ? 2 : 8,
                    paddingBottom: 2,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Text
                    accessibilityRole="header"
                    style={{
                      ...overviewType.meta,
                      fontWeight: "600",
                      color: section.id === "overdue" ? theme.overdue : theme.ink,
                      letterSpacing: 0.55,
                      textTransform: "uppercase",
                    }}
                  >
                    {section.title}
                  </Text>
                  {typeof section.totalCount === "number" ? (
                    <Text
                      style={{
                        ...overviewType.meta,
                        fontVariant: ["tabular-nums"],
                        color: theme.secondary,
                      }}
                    >
                      {section.totalCount}
                    </Text>
                  ) : null}
                  <View
                    style={{
                      flex: 1,
                      height: StyleSheet.hairlineWidth,
                      backgroundColor: theme.border,
                    }}
                  />
                  {showAll}
                </View>
              ) : null}
              {renderTaskRows(
                section.tasks,
                onPress,
                theme,
                compactRows,
                onLongPress,
                onAssigneesPress,
                currentUserId,
                selectedTaskId,
              )}
              {section.hideHeading && showAll ? (
                <View
                  style={{
                    alignItems: "flex-end",
                    paddingHorizontal: overviewChrome.headerPadH + 4,
                    paddingVertical: 6,
                  }}
                >
                  {showAll}
                </View>
              ) : null}
            </View>
          );
        })
      ) : (
        renderTaskRows(
          tasks,
          onPress,
          theme,
          compactRows,
          onLongPress,
          onAssigneesPress,
          currentUserId,
          selectedTaskId,
        )
      )}
      {footer}
    </View>
  );
}

export function TaskListFooterSpinner({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={{ paddingVertical: space.md, alignItems: "center" }}>
      <ActivityIndicator color={colors.brand} size="small" />
    </View>
  );
}
