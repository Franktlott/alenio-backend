import { View } from "react-native";
import { SegmentedControl, type SegmentOption } from "@/components/ui";
import {
  CONTENT_MAX_WIDTH,
  useAdaptiveLayout,
  useStatusClusterInset,
} from "@/lib/adaptive-layout";
import { WS } from "./workspace-ui";

export type WorkspaceViewMode =
  | "overview"
  | "calendar"
  | "tasks"
  | "development";

type Props = {
  mode: WorkspaceViewMode;
  onChange: (mode: WorkspaceViewMode) => void;
  calendarBadge?: number;
};

const OPTIONS: SegmentOption<WorkspaceViewMode>[] = [
  { key: "overview", label: "Overview" },
  { key: "calendar", label: "Calendar" },
  { key: "tasks", label: "Tasks" },
  { key: "development", label: "Members" },
];

export function WorkspaceViewToggle({
  mode,
  onChange,
  calendarBadge = 0,
}: Props) {
  const { columnWidth } = useAdaptiveLayout();
  const cluster = useStatusClusterInset();
  /** Sheet clears the rail; keep a page gutter so the control is not flush. */
  const padLeft = WS.pageGutter + cluster.left;
  const padRight = WS.pageGutter + cluster.right;
  const maxWidth = Math.min(columnWidth, CONTENT_MAX_WIDTH);
  const options: SegmentOption<WorkspaceViewMode>[] = OPTIONS.map((option) => {
    if (option.key === "calendar") return { ...option, badge: calendarBadge };
    return option;
  });

  return (
    <View
      style={{
        alignSelf: "center",
        width: "100%",
        maxWidth,
        marginTop: 8,
        marginBottom: 4,
        paddingLeft: padLeft,
        paddingRight: padRight,
      }}
    >
      <SegmentedControl
        options={options}
        value={mode}
        onChange={onChange}
        variant="quiet"
        fit="single-row"
        testID="workspace-view-toggle"
        testIDPrefix="workspace-view"
      />
    </View>
  );
}
