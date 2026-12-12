export type WalkItemType =
  | "TEMPERATURE"
  | "YES_NO"
  | "MULTIPLE_CHOICE"
  | "VISUAL_CHECK"
  | "QUANTITY"
  | "PHOTO"
  | "TEXT"
  | "INSTRUCTION";

export type WalkItemResponseStatus =
  | "NOT_STARTED"
  | "PASS"
  | "FAIL"
  | "NEEDS_ACTION"
  | "RESOLVED"
  | "NOT_APPLICABLE";

export type WalkPublishedTemplate = {
  id: string;
  teamId: string;
  name: string;
  description: string | null;
  workplace: string;
  scoringEnabled: boolean;
  status: string;
  version: number;
  estimatedDurationMinutes: number | null;
  publishedAt: string | null;
  sections: Array<{
    id: string;
    title: string;
    description: string | null;
    position: number;
    items: Array<{ id: string; type: string; title: string; position: number }>;
  }>;
  unsectionedItems?: Array<{ id: string; type: string; title: string; position: number }>;
};

export type WalkOccurrenceListItem = {
  id: string;
  runId?: string | null;
  scheduleId?: string;
  templateId: string;
  status: string;
  windowStart: string;
  dueAt: string;
  graceEndsAt?: string | null;
  template?: { id: string; name: string; description?: string | null };
  schedule?: { id: string; name: string | null; timezone?: string };
};

export type WalkRunCorrectiveAction = {
  id: string;
  title: string;
  actionType: string;
  instructions: string | null;
  required?: boolean;
  blocksCompletion: boolean;
  status: string;
  completedAt: string | null;
};

export type WalkRunItemResponse = {
  id: string;
  status: WalkItemResponseStatus | string;
  response: unknown;
  failed: boolean;
  notes: string | null;
  photoUrls: unknown;
  completedBy: string | null;
  completedAt: string | null;
  correctiveActions?: WalkRunCorrectiveAction[];
};

export type WalkRunSnapshotItem = {
  id: string;
  sectionId: string | null;
  type: WalkItemType | string;
  title: string;
  description: string | null;
  instructions: string | null;
  position: number;
  required: boolean;
  config: Record<string, unknown>;
  response: WalkRunItemResponse | null;
};

export type WalkRun = {
  id: string;
  teamId: string;
  templateId: string;
  templateVersion: number;
  status: string;
  startedByUserId: string | null;
  startedByName: string | null;
  deviceId: string | null;
  isTest: boolean;
  startedAt: string;
  completedAt: string | null;
  score: number | null;
  createdAt: string;
  updatedAt: string;
  template: {
    id: string;
    name: string;
    description: string | null;
    workplace: string;
    scoringEnabled: boolean;
    version: number;
    sections: Array<{
      id: string;
      title: string;
      description: string | null;
      position: number;
      items: Array<Omit<WalkRunSnapshotItem, "response">>;
    }>;
    unsectionedItems: Array<Omit<WalkRunSnapshotItem, "response">>;
  };
  items: WalkRunSnapshotItem[];
  progress: {
    total: number;
    answered: number;
    requiredRemaining: number;
  };
};

export type WalkRunListItem = WalkRun & { templateName?: string };

export function flattenRunItems(run: WalkRun): WalkRunSnapshotItem[] {
  if (Array.isArray(run.items) && run.items.length > 0) {
    return [...run.items].sort((a, b) => a.position - b.position);
  }
  const fromSections = [...(run.template.sections ?? [])]
    .sort((a, b) => a.position - b.position)
    .flatMap((section) =>
      [...section.items].sort((a, b) => a.position - b.position).map((item) => ({
        ...item,
        response: null as WalkRunItemResponse | null,
      })),
    );
  const loose = [...(run.template.unsectionedItems ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((item) => ({ ...item, response: null as WalkRunItemResponse | null }));
  return [...fromSections, ...loose];
}

export function isItemAnswered(item: WalkRunSnapshotItem): boolean {
  const status = item.response?.status;
  return Boolean(status && status !== "NOT_STARTED");
}
