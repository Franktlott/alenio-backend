import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "burnt";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react-native";
import { AppText, Card } from "@/components/ui";
import { ApiError } from "@/lib/api/api";
import {
  CONTENT_MAX_WIDTH,
  useAdaptiveLayout,
  useStatusClusterInset,
} from "@/lib/adaptive-layout";
import {
  completeWalkRun,
  fetchWalkRun,
  submitWalkItemResponse,
} from "@/lib/walks/api";
import {
  flattenRunItems,
  isItemAnswered,
  type WalkRunSnapshotItem,
} from "@/lib/walks/types";
import { colors } from "@/theme";

function paramValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function findOption(
  options: string[],
  matchers: RegExp[],
): string | undefined {
  for (const matcher of matchers) {
    const hit = options.find((opt) => matcher.test(opt));
    if (hit) return hit;
  }
  return undefined;
}

/** Product labels for visual checks → config option strings the API evaluates. */
function visualCheckChoices(config: Record<string, unknown>) {
  const passing = Array.isArray(config.passingOptions)
    ? (config.passingOptions as string[]).filter(Boolean)
    : ["Pass"];
  const failing = Array.isArray(config.failingOptions)
    ? (config.failingOptions as string[]).filter(Boolean)
    : ["Fail", "Needs attention"];

  const meets =
    findOption(passing, [/^meets$/i, /^pass$/i, /looks good/i]) ??
    passing[0] ??
    "Pass";
  const needsAttention =
    findOption(failing, [/needs\s*attention/i, /attention/i]) ??
    failing.find((opt) => !/^fail$/i.test(opt) && !/does\s*not/i.test(opt)) ??
    failing[0] ??
    "Needs attention";
  const doesNotMeet =
    findOption(failing, [/does\s*not\s*meet/i, /^fail$/i, /not\s*meet/i]) ??
    failing.find((opt) => opt !== needsAttention) ??
    failing[failing.length - 1] ??
    "Fail";

  return [
    { label: "Meets", option: meets, tone: "pass" as const },
    { label: "Needs Attention", option: needsAttention, tone: "attention" as const },
    { label: "Does Not Meet", option: doesNotMeet, tone: "fail" as const },
  ];
}

export default function GuidedWalkRunScreen() {
  const insets = useSafeAreaInsets();
  const cluster = useStatusClusterInset({ fullScreen: true });
  const adaptive = useAdaptiveLayout();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    teamId?: string | string[];
    runId?: string | string[];
  }>();
  const teamId = paramValue(params.teamId);
  const runId = paramValue(params.runId);
  const columnPad = {
    paddingLeft: Math.max(adaptive.contentPadLeft, cluster.left) + 16,
    paddingRight: Math.max(adaptive.contentPadRight, cluster.right) + 16,
  };

  const runQuery = useQuery({
    queryKey: ["guided-walk-run", teamId, runId],
    queryFn: () => fetchWalkRun(teamId!, runId!),
    enabled: Boolean(teamId && runId),
  });

  const run = runQuery.data;
  const items = useMemo(() => (run ? flattenRunItems(run) : []), [run]);
  const sections = useMemo(() => {
    const fromTemplate = [...(run?.template.sections ?? [])].sort(
      (a, b) => a.position - b.position,
    );
    const hasLoose = items.some((item) => !item.sectionId);
    const chips = fromTemplate.map((section) => ({
      id: section.id,
      title: section.title,
    }));
    if (hasLoose) chips.push({ id: "__loose__", title: "General" });
    return chips;
  }, [run, items]);

  const [sectionId, setSectionId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notesByItem, setNotesByItem] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!sections.length) return;
    if (sectionId && sections.some((s) => s.id === sectionId)) return;
    setSectionId(sections[0]!.id);
  }, [sections, sectionId]);

  useEffect(() => {
    if (!items.length) return;
    const firstOpen = items.find((item) => !isItemAnswered(item));
    setExpandedId((current) => {
      if (current && items.some((item) => item.id === current)) return current;
      return firstOpen?.id ?? items[0]?.id ?? null;
    });
  }, [items]);

  const visibleItems = useMemo(() => {
    if (!sectionId) return items;
    if (sectionId === "__loose__") return items.filter((item) => !item.sectionId);
    return items.filter((item) => item.sectionId === sectionId);
  }, [items, sectionId]);

  const submitMutation = useMutation({
    mutationFn: (input: {
      itemId: string;
      response: unknown;
      notes?: string | null;
    }) =>
      submitWalkItemResponse(teamId!, runId!, input.itemId, {
        response: input.response,
        notes: input.notes,
        skipFailureProcedure: true,
        adminOverride: true,
        adminOverrideReason: "Manager walk from Alenio",
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(["guided-walk-run", teamId, runId], next);
      void queryClient.invalidateQueries({ queryKey: ["guided-walks"] });
      const nextItems = flattenRunItems(next);
      const nextOpen = nextItems.find((item) => !isItemAnswered(item));
      if (nextOpen) setExpandedId(nextOpen.id);
    },
    onError: (error) => {
      toast({
        title: "Couldn’t save response",
        message: error instanceof Error ? error.message : "Please try again.",
        preset: "error",
      });
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeWalkRun(teamId!, runId!),
    onSuccess: (next) => {
      queryClient.setQueryData(["guided-walk-run", teamId, runId], next);
      void queryClient.invalidateQueries({ queryKey: ["guided-walks"] });
      setDone(true);
    },
    onError: (error) => {
      toast({
        title: "Couldn’t complete walk",
        message: error instanceof Error ? error.message : "Please try again.",
        preset: "error",
      });
    },
  });

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/guided-walks", params: { teamId: teamId ?? "" } });
  };

  const busy = submitMutation.isPending || completeMutation.isPending;
  const progress = run?.progress;
  const canComplete =
    Boolean(run) &&
    run?.status === "IN_PROGRESS" &&
    (progress?.requiredRemaining ?? 1) === 0;

  const sectionIndex = sections.findIndex((s) => s.id === sectionId);

  if (done && run) {
    return (
      <View style={styles.root} testID="guided-walk-complete">
        <View
          style={[
            styles.header,
            { paddingTop: insets.top + 8, ...columnPad },
          ]}
        >
          <AppText variant="pageTitle" color="#FFFFFF">
            Walk complete
          </AppText>
          <Pressable onPress={close} style={styles.close} accessibilityLabel="Close">
            <X size={18} color="#FFFFFF" strokeWidth={2.3} />
          </Pressable>
        </View>
        <View style={[styles.completeBody, columnPad]}>
          <View style={styles.completeIcon}>
            <CheckCircle2 size={36} color={colors.success} strokeWidth={2.2} />
          </View>
          <AppText variant="sectionTitle">{run.template.name}</AppText>
          <AppText variant="supporting">
            {progress
              ? `${progress.answered} of ${progress.total} checkpoints scored`
              : "Saved"}
            {run.score != null ? ` · Score ${run.score}` : ""}
          </AppText>
          <Pressable
            style={styles.primaryButton}
            onPress={close}
            accessibilityRole="button"
            testID="guided-walk-done"
          >
            <AppText variant="rowTitle" color="#FFFFFF">
              Done
            </AppText>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="guided-walk-run">
      <View
        style={[
          styles.header,
        { paddingTop: insets.top + 8, ...columnPad },
      ]}
      >
        <Pressable
          onPress={close}
          hitSlop={10}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={20} color="#FFFFFF" strokeWidth={2.3} />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText variant="pageTitle" color="#FFFFFF" numberOfLines={2}>
            {run?.template.name ?? "Walk"}
          </AppText>
          <AppText variant="supporting" color="rgba(255,255,255,0.78)">
            {progress
              ? `${progress.answered}/${progress.total} checkpoints`
              : "Loading…"}
          </AppText>
        </View>
        <Pressable
          onPress={close}
          hitSlop={10}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Close walk"
        >
          <X size={18} color="#FFFFFF" strokeWidth={2.3} />
        </Pressable>
      </View>

      {!teamId || !runId ? (
        <View style={[styles.centered, columnPad]}>
          <AppText variant="rowTitle">Missing walk</AppText>
        </View>
      ) : runQuery.isPending && !run ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : runQuery.error ? (
        <View style={[styles.centered, columnPad]}>
          <AppText variant="rowTitle">Couldn’t load walk</AppText>
          <AppText variant="supporting">
            {runQuery.error instanceof ApiError
              ? runQuery.error.message
              : "Please try again."}
          </AppText>
          <Pressable onPress={() => void runQuery.refetch()} style={styles.retry}>
            <AppText variant="meta" color={colors.brand}>
              Try again
            </AppText>
          </Pressable>
        </View>
      ) : (
        <>
          {sections.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.chips, columnPad]}
              style={styles.chipsScroll}
            >
              {sections.map((section) => {
                const active = section.id === sectionId;
                return (
                  <Pressable
                    key={section.id}
                    onPress={() => setSectionId(section.id)}
                    style={[styles.chip, active ? styles.chipActive : null]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    testID={`guided-walk-section-${section.id}`}
                  >
                    <AppText
                      variant="meta"
                      color={active ? "#FFFFFF" : colors.textSecondary}
                    >
                      {section.title}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              columnPad,
              {
                paddingBottom: Math.max(insets.bottom, 16) + 88,
                maxWidth: CONTENT_MAX_WIDTH,
                alignSelf: "center",
                width: "100%",
              },
            ]}
          >
            {visibleItems.map((item) => (
              <CheckpointCard
                key={item.id}
                item={item}
                open={expandedId === item.id}
                notes={notesByItem[item.id] ?? item.response?.notes ?? ""}
                busy={busy}
                onToggle={() =>
                  setExpandedId((current) => (current === item.id ? null : item.id))
                }
                onNotesChange={(value) =>
                  setNotesByItem((prev) => ({ ...prev, [item.id]: value }))
                }
                onSubmit={(response) =>
                  submitMutation.mutate({
                    itemId: item.id,
                    response,
                    notes: notesByItem[item.id] ?? item.response?.notes ?? null,
                  })
                }
              />
            ))}
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                paddingBottom: Math.max(insets.bottom, 12),
                ...columnPad,
              },
            ]}
          >
            <View style={styles.footerNav}>
              <Pressable
                style={[styles.navButton, sectionIndex <= 0 ? styles.navDisabled : null]}
                disabled={sectionIndex <= 0}
                onPress={() => {
                  const prev = sections[sectionIndex - 1];
                  if (prev) setSectionId(prev.id);
                }}
                accessibilityRole="button"
                accessibilityLabel="Previous section"
              >
                <ChevronLeft size={16} color={colors.textSecondary} />
                <AppText variant="meta" color={colors.textSecondary}>
                  Prev
                </AppText>
              </Pressable>
              <Pressable
                style={[
                  styles.navButton,
                  sectionIndex < 0 || sectionIndex >= sections.length - 1
                    ? styles.navDisabled
                    : null,
                ]}
                disabled={sectionIndex < 0 || sectionIndex >= sections.length - 1}
                onPress={() => {
                  const next = sections[sectionIndex + 1];
                  if (next) setSectionId(next.id);
                }}
                accessibilityRole="button"
                accessibilityLabel="Next section"
              >
                <AppText variant="meta" color={colors.textSecondary}>
                  Next
                </AppText>
                <ChevronRight size={16} color={colors.textSecondary} />
              </Pressable>
            </View>
            <Pressable
              style={[
                styles.primaryButton,
                !canComplete || busy ? styles.primaryDisabled : null,
              ]}
              disabled={!canComplete || busy}
              onPress={() => completeMutation.mutate()}
              accessibilityRole="button"
              testID="guided-walk-complete-button"
            >
              {completeMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <AppText variant="rowTitle" color="#FFFFFF">
                  {canComplete
                    ? "Complete walk"
                    : `${progress?.requiredRemaining ?? 0} required left`}
                </AppText>
              )}
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function CheckpointCard({
  item,
  open,
  notes,
  busy,
  onToggle,
  onNotesChange,
  onSubmit,
}: {
  item: WalkRunSnapshotItem;
  open: boolean;
  notes: string;
  busy: boolean;
  onToggle: () => void;
  onNotesChange: (value: string) => void;
  onSubmit: (response: unknown) => void;
}) {
  const answered = isItemAnswered(item);
  const status = item.response?.status;

  return (
    <Card
      padded={false}
      style={[styles.checkpoint, answered && !open ? styles.checkpointDone : null]}
      testID={`guided-walk-item-${item.id}`}
    >
      <Pressable
        style={styles.checkpointHeader}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.checkpointCopy}>
          <AppText variant="rowTitle" numberOfLines={open ? 4 : 2}>
            {item.title}
          </AppText>
          {answered && status ? (
            <AppText variant="meta" color={statusColor(status)}>
              {String(status).replace(/_/g, " ")}
            </AppText>
          ) : item.required ? (
            <AppText variant="meta" color={colors.textMuted}>
              Required
            </AppText>
          ) : null}
        </View>
        {answered && !open ? (
          <Check size={18} color={colors.success} strokeWidth={2.4} />
        ) : (
          <ChevronDown
            size={18}
            color={colors.textMuted}
            style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}
          />
        )}
      </Pressable>

      {open ? (
        <View style={styles.checkpointBody}>
          {item.description ? (
            <AppText variant="supporting">{item.description}</AppText>
          ) : null}
          {item.instructions ? (
            <AppText variant="supporting">{item.instructions}</AppText>
          ) : null}

          <ItemControls
            item={item}
            busy={busy}
            onSubmit={onSubmit}
          />

          <TextInput
            value={notes}
            onChangeText={onNotesChange}
            placeholder="Optional note"
            placeholderTextColor={colors.textMuted}
            style={styles.notes}
            multiline
            editable={!busy}
            testID={`guided-walk-notes-${item.id}`}
          />
        </View>
      ) : null}
    </Card>
  );
}

function ItemControls({
  item,
  busy,
  onSubmit,
}: {
  item: WalkRunSnapshotItem;
  busy: boolean;
  onSubmit: (response: unknown) => void;
}) {
  const config = item.config ?? {};
  const [tempValue, setTempValue] = useState("");
  const [textValue, setTextValue] = useState("");
  const [quantityValue, setQuantityValue] = useState("");

  if (item.type === "VISUAL_CHECK") {
    const choices = visualCheckChoices(config);
    return (
      <View style={styles.choiceRow}>
        {choices.map((choice) => (
          <Pressable
            key={choice.label}
            style={[
              styles.choiceButton,
              choice.tone === "pass"
                ? styles.choicePass
                : choice.tone === "attention"
                  ? styles.choiceAttention
                  : styles.choiceFail,
            ]}
            disabled={busy}
            onPress={() => onSubmit({ selectedOption: choice.option })}
            testID={`guided-walk-visual-${choice.tone}`}
          >
            <AppText
              variant="meta"
              color={
                choice.tone === "pass"
                  ? "#166534"
                  : choice.tone === "attention"
                    ? "#92400E"
                    : "#991B1B"
              }
            >
              {choice.label}
            </AppText>
          </Pressable>
        ))}
      </View>
    );
  }

  if (item.type === "YES_NO") {
    const yesLabel = typeof config.yesLabel === "string" ? config.yesLabel : "Yes";
    const noLabel = typeof config.noLabel === "string" ? config.noLabel : "No";
    return (
      <View style={styles.choiceRow}>
        <Pressable
          style={[styles.choiceButton, styles.choicePass]}
          disabled={busy}
          onPress={() => onSubmit({ answer: "YES" })}
        >
          <AppText variant="meta" color="#166534">
            {yesLabel}
          </AppText>
        </Pressable>
        <Pressable
          style={[styles.choiceButton, styles.choiceFail]}
          disabled={busy}
          onPress={() => onSubmit({ answer: "NO" })}
        >
          <AppText variant="meta" color="#991B1B">
            {noLabel}
          </AppText>
        </Pressable>
      </View>
    );
  }

  if (item.type === "MULTIPLE_CHOICE") {
    const options = Array.isArray(config.options)
      ? (config.options as string[])
      : [];
    const allowMultiple = Boolean(config.allowMultiple);
    return (
      <View style={styles.choiceColumn}>
        {options.map((option) => (
          <Pressable
            key={option}
            style={styles.optionButton}
            disabled={busy}
            onPress={() =>
              onSubmit({
                selected: allowMultiple ? [option] : [option],
              })
            }
          >
            <AppText variant="rowTitle">{option}</AppText>
          </Pressable>
        ))}
      </View>
    );
  }

  if (item.type === "TEMPERATURE") {
    const unit = config.unit === "C" ? "C" : "F";
    return (
      <View style={styles.inlineForm}>
        <TextInput
          value={tempValue}
          onChangeText={setTempValue}
          keyboardType="decimal-pad"
          placeholder={`°${unit}`}
          placeholderTextColor={colors.textMuted}
          style={styles.inlineInput}
          editable={!busy}
        />
        <Pressable
          style={styles.saveButton}
          disabled={busy || tempValue.trim() === "" || Number.isNaN(Number(tempValue))}
          onPress={() =>
            onSubmit({
              value: Number(tempValue),
              unit,
              source: "manual",
            })
          }
        >
          <AppText variant="meta" color="#FFFFFF">
            Save
          </AppText>
        </Pressable>
      </View>
    );
  }

  if (item.type === "QUANTITY") {
    return (
      <View style={styles.inlineForm}>
        <TextInput
          value={quantityValue}
          onChangeText={setQuantityValue}
          keyboardType="decimal-pad"
          placeholder={typeof config.unitLabel === "string" ? config.unitLabel : "Qty"}
          placeholderTextColor={colors.textMuted}
          style={styles.inlineInput}
          editable={!busy}
        />
        <Pressable
          style={styles.saveButton}
          disabled={
            busy || quantityValue.trim() === "" || Number.isNaN(Number(quantityValue))
          }
          onPress={() => onSubmit({ value: Number(quantityValue) })}
        >
          <AppText variant="meta" color="#FFFFFF">
            Save
          </AppText>
        </Pressable>
      </View>
    );
  }

  if (item.type === "TEXT") {
    return (
      <View style={styles.choiceColumn}>
        <TextInput
          value={textValue}
          onChangeText={setTextValue}
          placeholder={
            typeof config.placeholder === "string" ? config.placeholder : "Enter response"
          }
          placeholderTextColor={colors.textMuted}
          style={styles.notes}
          multiline
          editable={!busy}
        />
        <Pressable
          style={styles.saveButton}
          disabled={busy || !textValue.trim()}
          onPress={() => onSubmit({ text: textValue.trim() })}
        >
          <AppText variant="meta" color="#FFFFFF">
            Save
          </AppText>
        </Pressable>
      </View>
    );
  }

  if (item.type === "INSTRUCTION") {
    return (
      <Pressable
        style={[styles.choiceButton, styles.choicePass]}
        disabled={busy}
        onPress={() => onSubmit({ acknowledged: true })}
      >
        <AppText variant="meta" color="#166534">
          Acknowledge
        </AppText>
      </Pressable>
    );
  }

  if (item.type === "PHOTO") {
    return (
      <AppText variant="supporting">
        Photo capture is coming next. Add a note for now if needed, then mark other
        items.
      </AppText>
    );
  }

  return (
    <AppText variant="supporting">This item type isn’t runnable yet on mobile.</AppText>
  );
}

function statusColor(status: string): string {
  if (status === "PASS" || status === "RESOLVED") return colors.success;
  if (status === "NEEDS_ACTION") return colors.warning;
  if (status === "FAIL") return colors.error;
  return colors.textMuted;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBg },
  header: {
    backgroundColor: colors.brand,
    paddingBottom: 16,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 4 },
  back: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    marginTop: 2,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    marginTop: 2,
  },
  chipsScroll: { maxHeight: 52, flexGrow: 0 },
  chips: { gap: 8, paddingVertical: 12, paddingRight: 16 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.surfaceSecondary,
  },
  chipActive: { backgroundColor: colors.brand },
  scroll: { flex: 1 },
  scrollContent: { gap: 10, paddingTop: 4 },
  checkpoint: { borderRadius: 14, overflow: "hidden" },
  checkpointDone: { opacity: 0.92 },
  checkpointHeader: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  checkpointCopy: { flex: 1, minWidth: 0, gap: 2 },
  checkpointBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderCard,
    paddingTop: 12,
  },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choiceColumn: { gap: 8 },
  choiceButton: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  choicePass: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  choiceAttention: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  choiceFail: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  optionButton: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
  },
  inlineForm: { flexDirection: "row", alignItems: "center", gap: 8 },
  inlineInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 12,
    color: colors.textPrimary,
    backgroundColor: "#FFFFFF",
  },
  saveButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  notes: {
    minHeight: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.textPrimary,
    textAlignVertical: "top",
    backgroundColor: "#FFFFFF",
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderCard,
    backgroundColor: "#FFFFFF",
    paddingTop: 10,
    gap: 10,
  },
  footerNav: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  navButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  navDisabled: { opacity: 0.35 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryDisabled: { opacity: 0.45 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
  retry: { paddingTop: 4 },
  completeBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 24,
  },
  completeIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
});
