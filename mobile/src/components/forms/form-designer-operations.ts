import type { FormField, FormSection } from "../../lib/forms";

export const MAX_FORM_SECTIONS = 50;
export const MAX_FORM_FIELDS = 200;

type GenerateId = (prefix: "field" | "section") => string;

export function countFormFields(sections: readonly FormSection[]) {
  return sections.reduce((count, section) => count + section.fields.length, 0);
}

export function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const result = [...items];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}

function copyField(field: FormField, id: string, sourceIds?: ReadonlyMap<string, string>): FormField {
  return {
    ...field,
    id,
    ...(field.options ? { options: [...field.options] } : {}),
    ...(field.images ? { images: field.images.map((image) => ({ ...image })) } : {}),
    ...(field.calculation ? {
      calculation: {
        ...field.calculation,
        fieldIds: field.calculation.fieldIds.map((source) => sourceIds?.get(source) ?? source),
      },
    } : {}),
  };
}

function reserveIds(sections: readonly FormSection[], generate: GenerateId): GenerateId {
  const used = new Set<string>();
  for (const section of sections) {
    used.add(section.id);
    for (const field of section.fields) {
      used.add(field.id);
      // A legacy unresolved reference must not start pointing at a new clone.
      for (const source of field.calculation?.fieldIds ?? []) used.add(source);
    }
  }
  return (prefix) => {
    const base = generate(prefix);
    let id = base;
    for (let index = 1; used.has(id); index++) id = `${base}-${index}`;
    used.add(id);
    return id;
  };
}

export function duplicateField(sections: FormSection[], sectionId: string, fieldId: string, generate: GenerateId) {
  const section = sections.find((item) => item.id === sectionId);
  const index = section?.fields.findIndex((field) => field.id === fieldId) ?? -1;
  if (!section || index < 0 || countFormFields(sections) >= MAX_FORM_FIELDS) return sections;
  const id = reserveIds(sections, generate)("field");
  const fields = [...section.fields];
  fields.splice(index + 1, 0, copyField(fields[index], id));
  return sections.map((item) => item === section ? { ...section, fields } : item);
}

export function duplicateSection(sections: FormSection[], sectionId: string, generate: GenerateId) {
  const index = sections.findIndex((section) => section.id === sectionId);
  if (index < 0 || sections.length >= MAX_FORM_SECTIONS) return sections;
  const section = sections[index];
  if (countFormFields(sections) + section.fields.length > MAX_FORM_FIELDS) return sections;

  const freshId = reserveIds(sections, generate);
  const id = freshId("section");
  // Allocate every ID before copying formulas. Map each original source once so
  // forward references, chains, and formulas outside this section stay intact.
  const allocated = section.fields.map((field) => ({ field, id: freshId("field") }));
  const clonedIds = new Map(allocated.map(({ field, id }) => [field.id, id]));
  const fields = allocated.map(({ field, id }) => copyField(field, id, clonedIds));
  const next = [...sections];
  next.splice(index + 1, 0, { ...section, id, fields });
  return next;
}

export function removeFormulaSources(sections: FormSection[], ids: ReadonlySet<string>) {
  if (!ids.size) return sections;
  return sections.map((section) => {
    const fields = section.fields.map((field) => {
      const calculation = field.calculation;
      if (!calculation?.fieldIds.some((id) => ids.has(id))) return field;
      return {
        ...field,
        calculation: { ...calculation, fieldIds: calculation.fieldIds.filter((id) => !ids.has(id)) },
      };
    });
    return fields.some((field, index) => field !== section.fields[index]) ? { ...section, fields } : section;
  });
}
