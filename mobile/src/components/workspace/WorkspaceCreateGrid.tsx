import type { ReactNode } from "react";
import { View } from "react-native";
import { AlenioList, AlenioListRow, type TintName } from "@/components/ui";

export type WorkspaceCreateItem = {
  key: string;
  label: string;
  hint: string;
  /** Kept for callers; create rows no longer paint a tinted tile. */
  tint?: TintName;
  icon: ReactNode;
  onPress: () => void;
  testID: string;
};

/** Create choices as a kit list — same language as Workspace Settings. */
export function WorkspaceCreateGrid({ items }: { items: WorkspaceCreateItem[] }) {
  return (
    <View testID="workspace-create-grid">
      <AlenioList>
        {items.map((item) => (
          <AlenioListRow
            key={item.key}
            testID={item.testID}
            accessibilityLabel={`${item.label}. ${item.hint}`}
            leading={
              <View
                style={{
                  width: 32,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {item.icon}
              </View>
            }
            title={item.label}
            subtitle={item.hint}
            chevron
            onPress={item.onPress}
          />
        ))}
      </AlenioList>
    </View>
  );
}
