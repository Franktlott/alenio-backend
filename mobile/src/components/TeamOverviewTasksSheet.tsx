import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { TaskRow } from "@/components/workspace/TaskRow";
import type { Task } from "@/lib/types";
import { workspaceTasksOnly } from "@/lib/task-kind";

export type TeamOverviewTaskFilter =
  | "open"
  | "actionTasks"
  | "dueToday"
  | "overdue"
  | "completedToday";

type Props = {
  visible: boolean;
  filter: TeamOverviewTaskFilter;
  tasks: Task[];
  onClose: () => void;
  onTaskPress: (task: Task) => void;
  loading?: boolean;
};

type FilterConfig = {
  title: string;
  subtitle: (count: number) => string;
  empty: string;
};

const FILTER_CONFIG: Record<TeamOverviewTaskFilter, FilterConfig> = {
  open: {
    title: "Open tasks",
    subtitle: (count) => `${count} incomplete ${count === 1 ? "task" : "tasks"}`,
    empty: "No open tasks",
  },
  actionTasks: {
    title: "Needs action",
    subtitle: (count) =>
      `${count} ${count === 1 ? "task is" : "tasks are"} overdue or due today`,
    empty: "Nothing overdue or due today",
  },
  dueToday: {
    title: "Due today",
    subtitle: (count) => `${count} ${count === 1 ? "task is" : "tasks are"} due today`,
    empty: "Nothing due today",
  },
  overdue: {
    title: "Overdue tasks",
    subtitle: (count) => `${count} ${count === 1 ? "task needs" : "tasks need"} attention`,
    empty: "No overdue tasks",
  },
  completedToday: {
    title: "Completed today",
    subtitle: (count) => `${count} ${count === 1 ? "task was" : "tasks were"} completed today`,
    empty: "Nothing completed today",
  },
};

export function TeamOverviewTasksSheet({ visible, filter, tasks, onClose, onTaskPress, loading = false }: Props) {
  const config = FILTER_CONFIG[filter];
  const workspaceTasks = workspaceTasksOnly(tasks);

  return (
    <AlenioBottomSheet
      visible={visible}
      title={config.title}
      subtitle={loading ? "Loading tasks…" : config.subtitle(workspaceTasks.length)}
      onClose={onClose}
      compact
      showCloseButton
      showScrollIndicator={workspaceTasks.length > 5}
      testID={`snapshot-${filter}-tasks-sheet`}
    >
      {loading ? (
        <View style={styles.status} testID="snapshot-tasks-loading">
          <ActivityIndicator color="#4361EE" />
        </View>
      ) : workspaceTasks.length === 0 ? (
        <View style={styles.status} testID="snapshot-tasks-empty">
          <Text style={styles.empty}>{config.empty}</Text>
        </View>
      ) : (
        <View style={styles.list} testID="snapshot-tasks-list">
          {workspaceTasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              compact
              onPress={() => onTaskPress(task)}
            />
          ))}
        </View>
      )}
    </AlenioBottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 5,
  },
  status: {
    paddingVertical: 24,
    alignItems: "center",
  },
  empty: {
    fontSize: 12,
    color: "#667085",
  },
});
