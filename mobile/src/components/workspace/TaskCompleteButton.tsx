import { Check } from "lucide-react-native";
import { Button, buttonInk } from "@/components/ui";
import { workspaceColors } from "./workspace-colors";

export function TaskCompleteButton({
  onPress,
  label = "Mark complete",
  accessibilityLabel = "Mark complete",
  loading = false,
  testID,
}: {
  onPress: () => void;
  label?: string;
  accessibilityLabel?: string;
  loading?: boolean;
  testID: string;
}) {
  return (
    <Button
      variant="primary"
      fullWidth
      onPress={onPress}
      label={loading ? undefined : label}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: loading, disabled: loading }}
      loading={loading}
      icon={<Check size={16} color={buttonInk("primary")} strokeWidth={2.5} />}
      style={{
        height: 44,
        backgroundColor: workspaceColors.light.accent,
        shadowOpacity: 0,
        elevation: 0,
      }}
      testID={testID}
    />
  );
}
