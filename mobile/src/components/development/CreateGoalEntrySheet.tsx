import React from "react";
import { Pencil } from "lucide-react-native";
import {
  AlenioBottomSheet,
} from "@/components/AlenioBottomSheet";
import { SenecaIcon } from "@/components/seneca/SenecaIcon";
import { WorkspaceCreateGrid } from "@/components/workspace/WorkspaceCreateGrid";
import { tintInk } from "@/components/ui";

export type CreateGoalEntryMode = "seneca" | "scratch";

type Props = {
  visible: boolean;
  memberName: string;
  /** Signed-in person is creating a goal for themselves. */
  isSelf?: boolean;
  onClose: () => void;
  onSelect: (mode: CreateGoalEntryMode) => void;
};

export function CreateGoalEntrySheet({
  visible,
  memberName,
  isSelf = false,
  onClose,
  onSelect,
}: Props) {
  const firstName =
    memberName.trim().split(/\s+/)[0] || memberName || "this teammate";

  return (
    <AlenioBottomSheet
      visible={visible}
      title="Add a goal"
      subtitle={
        isSelf
          ? "How do you want to start your goal?"
          : `How do you want to start ${firstName}'s goal?`
      }
      onClose={onClose}
      compact
      showCloseButton
      scrollEnabled={false}
      testID="create-goal-entry-sheet"
    >
      <WorkspaceCreateGrid
        items={[
          {
            key: "seneca",
            label: "Generate with Seneca",
            hint: "Seneca drafts the title and actions.",
            tint: "lavender",
            icon: <SenecaIcon size={22} />,
            testID: "create-goal-entry-seneca",
            onPress: () => onSelect("seneca"),
          },
          {
            key: "scratch",
            label: "Start from scratch",
            hint: "Write the skill and actions yourself.",
            tint: "sky",
            icon: (
              <Pencil size={16} color={tintInk("sky")} strokeWidth={2.2} />
            ),
            testID: "create-goal-entry-scratch",
            onPress: () => onSelect("scratch"),
          },
        ]}
      />
    </AlenioBottomSheet>
  );
}
