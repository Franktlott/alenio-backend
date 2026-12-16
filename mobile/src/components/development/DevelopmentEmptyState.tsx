import React, { type ComponentType } from "react";
import { StyleSheet, Text, View } from "react-native";

type EmptyIcon = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

/** Quiet mark for a blank Goals or Check-ins page. The icon says which one. */
export function DevelopmentEmptyMark({
  icon: Icon,
  label,
}: {
  icon: EmptyIcon;
  label: string;
}) {
  return (
    <View accessibilityRole="image" accessibilityLabel={label} style={styles.markHalo}>
      <View style={styles.markTile}>
        <Icon size={26} color="#0284C7" strokeWidth={2.1} />
      </View>
    </View>
  );
}

/**
 * Shared empty state for the Development pane so the Goals and Check-ins
 * sections read with identical type, spacing, and voice.
 */
export function DevelopmentEmptyState({
  icon: Icon,
  title,
  body,
  testID,
}: {
  icon: EmptyIcon;
  title: string;
  body: string;
  testID?: string;
}) {
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.halo}>
        <View style={styles.iconTile}>
          <Icon size={19} color="#6D4AFF" strokeWidth={2.2} />
        </View>
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  markHalo: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E0F2FE",
  },
  markTile: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#BAE6FD",
  },
  wrap: { paddingVertical: 12, paddingHorizontal: 12, alignItems: "center" },
  halo: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E0F2FE",
  },
  iconTile: {
    width: 33,
    height: 33,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BAE6FD",
    backgroundColor: "#FFFFFF",
  },
  title: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: "#0F172A",
    textAlign: "center",
  },
  body: {
    marginTop: 3,
    maxWidth: 250,
    fontSize: 10.5,
    lineHeight: 14,
    color: "#6B7688",
    textAlign: "center",
  },
});
