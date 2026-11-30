import React, { useCallback } from "react";
import { CheckInRecordingSheet } from "@/components/development/CheckInRecordingSheet";
import { CheckInRecordingPill } from "@/components/development/CheckInRecordingPill";
import { OPEN_CHECK_IN_TITLE } from "@/lib/open-check-in";
import { useCheckInRecordingStore } from "@/lib/state/check-in-recording-store";

/**
 * App-shell host: keeps the check-in capture alive while the full screen is
 * minimized to the floating pill so leaders can browse Alenio mid-conversation.
 */
export function CheckInRecordingHost() {
  const active = useCheckInRecordingStore((s) => s.active);
  const expanded = useCheckInRecordingStore((s) => s.expanded);
  const session = useCheckInRecordingStore((s) => s.session);
  const minimize = useCheckInRecordingStore((s) => s.minimize);
  const close = useCheckInRecordingStore((s) => s.close);

  const handleClose = useCallback(() => {
    const onClose = useCheckInRecordingStore.getState().session?.onClose;
    close();
    onClose?.();
  }, [close]);

  const handleWriteManually = useCallback(() => {
    const onWriteManually =
      useCheckInRecordingStore.getState().session?.onWriteManually;
    close();
    onWriteManually?.();
  }, [close]);

  const handleProcessingStarted = useCallback(
    (recordingId: string) => {
      const onProcessingStarted =
        useCheckInRecordingStore.getState().session?.onProcessingStarted;
      close();
      onProcessingStarted?.(recordingId);
    },
    [close],
  );

  if (!active || !session) {
    return null;
  }

  return (
    <>
      <CheckInRecordingSheet
        visible
        expanded={expanded}
        teamId={session.teamId}
        memberUserId={session.memberUserId}
        memberName={session.memberName}
        templateId={null}
        templateTitle={OPEN_CHECK_IN_TITLE}
        questions={[]}
        resumeRecording={session.resumeRecording}
        onMinimize={minimize}
        onClose={handleClose}
        onWriteManually={handleWriteManually}
        onProcessingStarted={handleProcessingStarted}
      />
      <CheckInRecordingPill />
    </>
  );
}
