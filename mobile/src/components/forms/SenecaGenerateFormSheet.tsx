import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, Sparkles, Trash2, X } from "lucide-react-native";
import { SenecaIcon } from "@/components/seneca/SenecaIcon";
import {
  DRAFT_IDEAS, MAX_DRAFT_ITEMS, MAX_DRAFT_PROMPT, definitionFromDraft, draftIssue, ideaPrompt, toDraftItems, type DraftItem,
} from "@/lib/form-seneca-draft";
import { formsApi, type FormDefinition } from "@/lib/forms";
import { useFormCardTheme } from "./FormCard";

type Phase = "prompt" | "generating" | "review";

/**
 * Build a checklist with Seneca: describe the routine, review the drafted items, then create a draft form
 * that opens in the builder. Seneca only drafts; nothing is published or scheduled from here.
 */
export function SenecaGenerateFormSheet({ visible, teamId, saving = false, error = null, onClose, onCreate }: {
  visible: boolean;
  teamId: string;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onCreate: (definition: FormDefinition) => void;
}) {
  const insets = useSafeAreaInsets();
  const theme = useFormCardTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [phase, setPhase] = useState<Phase>("prompt");
  const [prompt, setPrompt] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [showProgress, setShowProgress] = useState(true);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPhase("prompt"); setPrompt(""); setTitle(""); setDescription(""); setShowProgress(true); setItems([]); setLocalError(null);
  }, [visible]);

  const generate = async (text = prompt) => {
    const trimmed = text.trim();
    if (trimmed.length < 3) { setLocalError("Describe the routine, then generate."); return; }
    setPhase("generating");
    setLocalError(null);
    try {
      const draft = await formsApi.senecaDraft(teamId, trimmed);
      setTitle(draft.title);
      setDescription(draft.description);
      setShowProgress(draft.showProgress);
      setItems(toDraftItems(draft.items));
      setPhase("review");
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Seneca could not build that checklist.");
      setPhase("prompt");
    }
  };

  const create = () => {
    const issue = draftIssue({ title, items });
    if (issue) { setLocalError(issue); return; }
    setLocalError(null);
    onCreate(definitionFromDraft({ title, description, showProgress, items }));
  };
  const updateItem = (key: string, patch: Partial<DraftItem>) =>
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  const shownError = localError || error;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
      onRequestClose={saving ? undefined : onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.body, { paddingTop: Platform.OS === "ios" ? 8 : insets.top, paddingBottom: insets.bottom }]} testID="forms-seneca-sheet">
          <View style={styles.grabber} />
          <View style={styles.header}>
            <Image source={require("@/assets/alenio-icon.png")} style={styles.logo} />
            <View style={styles.headerCopy}>
              <Text style={styles.title}>{phase === "review" ? "Review your checklist" : "Build with Seneca"}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>Forms & Checklists</Text>
            </View>
            <Pressable onPress={onClose} disabled={saving} hitSlop={10} style={styles.close} accessibilityLabel="Close">
              <X size={16} color={theme.secondary} />
            </Pressable>
          </View>

          {phase === "generating" ? (
            <View style={styles.center}>
              <SenecaIcon size={44} />
              <Text style={styles.centerTitle}>Seneca is drafting your checklist</Text>
              <Text style={styles.centerBody}>Writing clear, actionable items…</Text>
              <ActivityIndicator color={theme.secondary} style={{ marginTop: 6 }} />
            </View>
          ) : (
            <>
              <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {phase === "prompt" ? (
                  <>
                    <View style={styles.banner}>
                      <Sparkles size={16} color={theme.secondary} strokeWidth={2} />
                      <Text style={styles.bannerText}>
                        Tell Seneca about the routine. It drafts a checklist for you to review and change before anything is created.
                      </Text>
                    </View>
                    <Text style={styles.label}>What is this checklist for?</Text>
                    <TextInput
                      value={prompt} onChangeText={setPrompt} multiline maxLength={MAX_DRAFT_PROMPT}
                      placeholder="For example: opening routine for a bakery, including the ovens, fridges and till float."
                      placeholderTextColor={theme.secondary} style={styles.promptInput} testID="forms-seneca-prompt"
                    />
                    <Text style={styles.label}>Start from an idea</Text>
                    <View style={styles.chips}>
                      {DRAFT_IDEAS.map((idea) => (
                        <Pressable key={idea} onPress={() => void generate(ideaPrompt(idea))} style={styles.chip} accessibilityRole="button">
                          <Text style={styles.chipText}>{idea}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={styles.label}>Title</Text>
                    <TextInput value={title} onChangeText={setTitle} maxLength={300} style={styles.input} testID="forms-seneca-title" />
                    <Text style={styles.label}>Description</Text>
                    <TextInput value={description} onChangeText={setDescription} multiline maxLength={2000} style={[styles.input, styles.multiline]} />
                    <View style={styles.rowBetween}>
                      <Text style={styles.label}>Items ({items.length})</Text>
                      <View style={styles.progressToggle}>
                        <Text style={styles.small}>Show progress</Text>
                        <Switch value={showProgress} onValueChange={setShowProgress} trackColor={{ false: theme.border, true: theme.plum }} />
                      </View>
                    </View>
                    {items.map((item) => (
                      <View key={item.key} style={styles.item}>
                        <TextInput
                          value={item.label} onChangeText={(label) => updateItem(item.key, { label })} multiline maxLength={300}
                          placeholder="Item" placeholderTextColor={theme.secondary} style={styles.itemInput}
                        />
                        <Pressable
                          onPress={() => updateItem(item.key, { evidence: item.evidence === "photo" ? "none" : "photo" })}
                          hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: item.evidence === "photo" }}
                          accessibilityLabel="Ask for a photo" style={[styles.iconBtn, item.evidence === "photo" && styles.iconBtnOn]}>
                          <Camera size={15} color={item.evidence === "photo" ? theme.plum : theme.secondary} />
                        </Pressable>
                        <Pressable onPress={() => setItems((current) => current.filter((entry) => entry.key !== item.key))}
                          hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove item" style={styles.iconBtn}>
                          <Trash2 size={15} color={theme.secondary} />
                        </Pressable>
                      </View>
                    ))}
                    {items.length < MAX_DRAFT_ITEMS ? (
                      <Pressable
                        onPress={() => setItems((current) => [...current, { key: `new-${Date.now()}-${current.length}`, label: "", instructions: "", required: true, evidence: "none" }])}
                        style={styles.add} accessibilityRole="button">
                        <Text style={styles.addText}>+ Add item</Text>
                      </Pressable>
                    ) : null}
                  </>
                )}
                {shownError ? <Text style={styles.error} accessibilityRole="alert">{shownError}</Text> : null}
              </ScrollView>

              <View style={styles.footer}>
                {phase === "prompt" ? (
                  <Pressable onPress={() => void generate()} disabled={prompt.trim().length < 3}
                    style={[styles.primary, prompt.trim().length < 3 && styles.primaryOff]}
                    accessibilityRole="button" testID="forms-seneca-generate">
                    <Sparkles size={15} color="#FFFFFF" strokeWidth={2.2} />
                    <Text style={styles.primaryText}>Generate checklist</Text>
                  </Pressable>
                ) : (
                  <View style={styles.footerRow}>
                    <Pressable onPress={() => { setPhase("prompt"); setLocalError(null); }} disabled={saving} style={styles.secondary} accessibilityRole="button">
                      <Text style={styles.secondaryText}>Back</Text>
                    </Pressable>
                    <Pressable onPress={create} disabled={saving} style={[styles.primary, styles.flexWide, saving && { opacity: 0.7 }]}
                      accessibilityRole="button" testID="forms-seneca-create">
                      {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
                      <Text style={styles.primaryText}>Create draft</Text>
                    </Pressable>
                  </View>
                )}
                <View style={styles.powered}>
                  <SenecaIcon size={16} />
                  <Text style={styles.poweredText}>Powered by Seneca • Review before creating</Text>
                </View>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type Theme = ReturnType<typeof useFormCardTheme>;

const makeStyles = (t: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.neutral },
  body: { flex: 1 },
  grabber: { width: 38, height: 5, borderRadius: 3, backgroundColor: t.border, alignSelf: "center", marginBottom: 8 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  logo: { width: 30, height: 30, borderRadius: 9 },
  headerCopy: { flex: 1, minWidth: 0 },
  title: { fontSize: 16, lineHeight: 20, fontWeight: "600", color: t.ink },
  subtitle: { marginTop: 1, fontSize: 12, lineHeight: 15, fontWeight: "400", color: t.secondary },
  close: { width: 30, height: 30, borderRadius: 15, backgroundColor: t.control, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 10 },
  centerTitle: { fontSize: 15, fontWeight: "600", color: t.ink, textAlign: "center" },
  centerBody: { fontSize: 13, lineHeight: 18, color: t.secondary, textAlign: "center" },
  scroll: { paddingHorizontal: 16, paddingBottom: 18, gap: 10 },
  banner: { borderRadius: 12, padding: 12, backgroundColor: t.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "400", color: t.secondary },
  label: { fontSize: 12, fontWeight: "600", color: t.ink, marginTop: 4 },
  promptInput: { minHeight: 100, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, backgroundColor: t.surface, padding: 12, fontSize: 14, color: t.ink, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: t.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border },
  chipText: { fontSize: 12, fontWeight: "500", color: t.ink },
  input: { minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, fontWeight: "500", color: t.ink },
  multiline: { minHeight: 64, fontWeight: "400", textAlignVertical: "top" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progressToggle: { flexDirection: "row", alignItems: "center", gap: 8 },
  small: { fontSize: 12, fontWeight: "400", color: t.secondary },
  item: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemInput: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: t.ink },
  iconBtn: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: t.control },
  iconBtnOn: { backgroundColor: t.soft },
  add: { borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, borderRadius: 12, paddingVertical: 10, alignItems: "center", backgroundColor: t.surface },
  addText: { fontSize: 13, fontWeight: "500", color: t.secondary },
  error: { fontSize: 13, color: "#B42318" },
  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border, gap: 8, backgroundColor: t.surface },
  footerRow: { flexDirection: "row", gap: 10 },
  primary: { minHeight: 44, borderRadius: 12, backgroundColor: t.plum, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  primaryOff: { opacity: 0.45 },
  flexWide: { flex: 1.4 },
  primaryText: { fontSize: 14, fontWeight: "600", color: "#FFFFFF" },
  secondary: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, alignItems: "center", justifyContent: "center", backgroundColor: t.surface },
  secondaryText: { fontSize: 14, fontWeight: "500", color: t.ink },
  powered: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  poweredText: { fontSize: 11, fontWeight: "400", color: t.secondary },
});
