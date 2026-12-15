import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { CheckSquare, Camera, FileText } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { formsApi } from "@/lib/forms";
import type { SenecaBuildFormProposal } from "@/lib/seneca-api";

type Props = {
  teamId: string;
  proposal: SenecaBuildFormProposal;
  onCreated: (summary: string) => void;
  onDismiss: () => void;
};

const PREVIEW_ITEMS = 6;

/**
 * Seneca's checklist draft. Confirming saves an unpublished draft form and opens the builder to review it;
 * Seneca never publishes or schedules anything.
 */
export function SenecaBuildFormCard({ teamId, proposal, onCreated, onDismiss }: Props) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? proposal.items : proposal.items.slice(0, PREVIEW_ITEMS);
  const hidden = proposal.items.length - shown.length;

  const create = useMutation({
    mutationFn: () => formsApi.create(teamId, proposal.definition),
    onSuccess: async (draft) => {
      await queryClient.invalidateQueries({ queryKey: ["workspace-forms"] });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onCreated(`Done — "${proposal.title}" is saved as a draft. Review it, then publish and schedule it when you're ready.`);
      router.push({ pathname: "/workspace-forms", params: { teamId, view: "draft", id: draft.id } });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not create this draft."),
  });

  return (
    <View style={styles.card} testID="seneca-build-form-confirm">
      <View style={styles.head}>
        <FileText size={16} color="#4361EE" />
        <Text style={styles.title} numberOfLines={2}>{proposal.title}</Text>
      </View>
      {proposal.description ? <Text style={styles.description}>{proposal.description}</Text> : null}
      <View style={styles.items}>
        {shown.map((item, index) => (
          <View key={`${index}-${item.label}`} style={styles.item}>
            <CheckSquare size={14} color="#64748B" />
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{item.label}</Text>
              {item.instructions ? <Text style={styles.itemHint} numberOfLines={2}>{item.instructions}</Text> : null}
            </View>
            {item.evidence === "photo" ? <Camera size={13} color="#94A3B8" /> : null}
          </View>
        ))}
        {hidden > 0 ? (
          <Pressable onPress={() => setExpanded(true)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.more}>Show {hidden} more</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Pressable
          onPress={() => { setError(null); create.mutate(); }}
          disabled={create.isPending}
          style={styles.primary}
          accessibilityRole="button"
          testID="seneca-build-form-create"
        >
          {create.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Create draft</Text>}
        </Pressable>
        <Pressable onPress={onDismiss} disabled={create.isPending} style={styles.ghost} accessibilityRole="button">
          <Text style={styles.ghostText}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10, padding: 14, gap: 10, borderRadius: 14,
    backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#E2E8F0",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: "700", color: "#0F172A" },
  description: { fontSize: 13, lineHeight: 18, color: "#475569", fontWeight: "500" },
  items: { gap: 8 },
  item: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  itemCopy: { flex: 1 },
  itemLabel: { fontSize: 13, color: "#0F172A", fontWeight: "600" },
  itemHint: { marginTop: 1, fontSize: 12, color: "#64748B" },
  more: { fontSize: 13, fontWeight: "600", color: "#4361EE" },
  error: { fontSize: 13, color: "#DC2626" },
  actions: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#E2E8F0" },
  primary: {
    backgroundColor: "#4361EE", borderRadius: 10, paddingVertical: 12, alignItems: "center",
    minHeight: 44, justifyContent: "center",
  },
  primaryText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
  ghost: { paddingVertical: 8, alignItems: "center" },
  ghostText: { fontSize: 13, fontWeight: "600", color: "#94A3B8" },
});
