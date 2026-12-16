export type CheckInCallPushData = {
  type: "video_call";
  callKind: "check_in";
  roomId: string;
  roomName?: unknown;
};

export function isCheckInCallPush(data: unknown): data is CheckInCallPushData {
  if (!data || typeof data !== "object") return false;
  const { type, callKind, roomId } = data as Record<string, unknown>;
  return (
    type === "video_call" &&
    callKind === "check_in" &&
    typeof roomId === "string" &&
    roomId.trim().length > 0
  );
}
