import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { formsApi } from "./forms";

/** Downloads a form's responses as CSV and opens the share sheet so a manager can save or send it. */
export async function shareFormResponsesCsv(teamId: string, formId: string): Promise<void> {
  const { filename, csv } = await formsApi.exportCsv(teamId, formId);
  const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!directory || !(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  const uri = `${directory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 });
  await Sharing.shareAsync(uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: filename });
}
