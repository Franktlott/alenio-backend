import { describe, expect, test } from "bun:test";
import {
  conversationHasBuildFormTopic,
  finalizeBuildFormProposal,
  isBuildFormQuestion,
} from "./seneca-build-form";

describe("Seneca checklist drafts", () => {
  test("recognizes requests to build a checklist or form, not tasks or check-ins", () => {
    expect(isBuildFormQuestion("Build me an opening checklist for the bakery")).toBe(true);
    expect(isBuildFormQuestion("can you create a restroom cleaning routine")).toBe(true);
    expect(isBuildFormQuestion("make a form for equipment repair requests")).toBe(true);
    expect(isBuildFormQuestion("create a task for Sam to finish the checklist")).toBe(false);
    expect(isBuildFormQuestion("schedule a check-in with Sam")).toBe(false);
    expect(isBuildFormQuestion("how is my team doing")).toBe(false);
  });

  test("keeps refining a draft only right after one was shown", () => {
    const shown = [{ role: "assistant", content: "Here's a draft checklist, \"Opening\", with 6 items." }];
    expect(conversationHasBuildFormTopic(shown, "also add a photo of the safe")).toBe(true);
    expect(conversationHasBuildFormTopic(shown, "how many people are on shift")).toBe(false);
    expect(conversationHasBuildFormTopic([], "also add a photo of the safe")).toBe(false);
  });

  test("turns model output into a validated draft of completion items", () => {
    const proposal = finalizeBuildFormProposal({
      title: "opening procedures",
      description: "Get ready for the day.",
      items: [
        { label: "unlock the front door.", required: true },
        { label: "Check fridge temperatures", instructions: "Record any above 41F", evidence: "photo" },
        { label: "Unlock the front door" },
        "Turn on the ovens",
        { label: "   " },
        null,
      ],
    });
    expect(proposal).not.toBeNull();
    expect(proposal!.title).toBe("Opening procedures");
    expect(proposal!.showProgress).toBe(true);
    expect(proposal!.items.map((item) => item.label)).toEqual([
      "Unlock the front door", "Check fridge temperatures", "Turn on the ovens",
    ]);
    expect(proposal!.definition.sections[0]!.title).toBe("Opening procedures");
    const fields = proposal!.definition.sections[0]!.fields;
    expect(fields.every((field) => field.type === "completion")).toBe(true);
    expect(fields[1]).toMatchObject({ evidence: "photo", helpText: "Record any above 41F" });
    expect(new Set(fields.map((field) => field.id)).size).toBe(3);
    // Never schedules, publishes or kinds itself.
    expect("kind" in proposal!.definition).toBe(false);
  });

  test("returns nothing without usable items", () => {
    expect(finalizeBuildFormProposal(null)).toBeNull();
    expect(finalizeBuildFormProposal({ title: "Empty", items: [] })).toBeNull();
    expect(finalizeBuildFormProposal({ items: "nope" })).toBeNull();
  });
});
