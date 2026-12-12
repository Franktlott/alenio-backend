import { ClipboardList, Plus } from "lucide-react-native";
import { Text, View } from "react-native";
import { Button } from "@/components/ui";
import { overviewChrome, overviewType } from "./workspace-ui";
import type { WorkspaceColors } from "./workspace-colors";

type Props = {
  title: string;
  accentTitle?: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  theme: WorkspaceColors;
  /** Kept for callers; layout matches Calendar empty (icon + copy, no art). */
  welcome?: boolean;
};

/** Empty task list — same language as Calendar day empty: icon, copy, soft CTA. */
export function TasksEmptyState({
  title,
  accentTitle,
  subtitle,
  actionLabel,
  onAction,
  theme,
}: Props) {
  const combinedTitle = accentTitle
    ? `${title} ${accentTitle}`.replace(/\s+/g, " ").trim()
    : title;

  return (
    <View
      testID="empty-state"
      style={{
        flexGrow: 1,
        alignSelf: "stretch",
        width: "100%",
        minHeight: 200,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 28,
        paddingHorizontal: overviewChrome.bodyPad,
        gap: 8,
      }}
    >
      <View style={{
        width: overviewChrome.headerIcon,
        height: overviewChrome.headerIcon,
        borderRadius: overviewChrome.headerIconRadius,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.soft,
      }}>
        <ClipboardList size={18} color={theme.accent} strokeWidth={2.2} />
      </View>
      <Text style={{ ...overviewType.rowTitle, fontWeight: "600", color: theme.ink, textAlign: "center" }}>
        {combinedTitle}
      </Text>
      {subtitle ? (
        <Text style={{ ...overviewType.supporting, color: theme.secondary, textAlign: "center", maxWidth: 260 }}>
          {subtitle}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="soft"
          size="sm"
          icon={<Plus size={13} color={theme.accent} strokeWidth={2.6} />}
          testID="empty-state-action"
          style={{ alignSelf: "center", backgroundColor: theme.soft, borderRadius: 999 }}
        >
          <Text style={{ ...overviewType.supporting, fontWeight: "600", color: theme.accent }}>
            {actionLabel}
          </Text>
        </Button>
      ) : null}
    </View>
  );
}