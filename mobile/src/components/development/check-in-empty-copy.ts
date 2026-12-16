/** Leader vs member copy for the blank Check-ins pane. */
export function checkInEmptyCopy({
  isSelf,
  canCreate,
  memberName,
}: {
  isSelf: boolean;
  canCreate: boolean;
  memberName: string;
}): {
  title: string;
  body: string;
  startLabel: string | null;
  scheduleLabel: string | null;
} {
  const firstName =
    memberName.trim().split(/\s+/)[0] || memberName || "this teammate";

  if (!canCreate) {
    return {
      title: "No check-ins yet",
      body: isSelf
        ? "Your check-ins will appear here once a leader runs one."
        : `Check-ins with ${firstName} will appear here once a leader runs one.`,
      startLabel: null,
      scheduleLabel: null,
    };
  }

  if (isSelf) {
    return {
      title: "No check-ins yet",
      body: "When a leader completes a check-in with you, it will show up here.",
      startLabel: null,
      scheduleLabel: null,
    };
  }

  return {
    title: "No check-ins yet",
    body: `Start a check-in with ${firstName} now, or schedule one for later.`,
    startLabel: "Start a check-in",
    scheduleLabel: "Schedule a check-in",
  };
}
