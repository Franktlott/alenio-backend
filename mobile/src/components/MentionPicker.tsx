import React, { useMemo } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  FlatList,
} from "react-native";
import { UserAvatar } from "@/components/UserAvatar";

interface MentionUser {
  id: string;
  name: string;
  image: string | null;
}

interface MentionPickerProps {
  users: MentionUser[];
  query: string;
  onSelect: (user: { id: string; name: string }) => void;
}

/** Vertical mention list above the composer — one person per row. */
export function MentionPicker({ users, query, onSelect }: MentionPickerProps) {
  const filtered = useMemo(
    () =>
      users
        .filter((u) => u.name.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 6),
    [users, query],
  );

  if (filtered.length === 0) return null;

  return (
    <View style={styles.card} testID="mention-picker">
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={filtered.length > 4}
        bounces={false}
        style={styles.list}
        renderItem={({ item, index }) => (
          <Pressable
            testID={`mention-picker-user-${item.id}`}
            onPress={() => onSelect({ id: item.id, name: item.name })}
            accessibilityRole="button"
            accessibilityLabel={`Mention ${item.name}`}
            style={({ pressed }) => [
              styles.row,
              index < filtered.length - 1 ? styles.rowBorder : null,
              pressed ? styles.rowPressed : null,
            ]}
          >
            {/* Inner row forced horizontal so avatar + name stay on one line */}
            <View style={styles.rowInner}>
              <UserAvatar
                user={item}
                size={36}
                radius={18}
                backgroundColor="#EEF2FF"
                textColor="#4361EE"
                fontSize={13}
                showOnlineIndicator={false}
              />
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(15, 23, 42, 0.1)",
    overflow: "hidden",
    alignSelf: "stretch",
    ...Platform.select({
      ios: {
        shadowColor: "#0F172A",
        shadowOpacity: 0.18,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
      },
      android: {
        elevation: 10,
      },
      default: {},
    }),
  },
  list: {
    maxHeight: 260,
    width: "100%",
  },
  row: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 52,
    justifyContent: "center",
  },
  rowInner: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E8EDF3",
  },
  rowPressed: {
    backgroundColor: "#F1F5F9",
  },
  name: {
    marginLeft: 12,
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "600",
    color: "#111827",
  },
});
