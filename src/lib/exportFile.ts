import { repo } from "../db";
import { backupFilename } from "../db/backup";
import type { Settings } from "../db/types";

/** Builds the backup, triggers a file download, and records the export time. */
export async function exportData(update: (p: Partial<Settings>) => Promise<void>): Promise<void> {
  // Record the export first, so the file itself says when it was made (restoring it does not bring back "never").
  await update({ lastBackupAt: new Date().toISOString() });
  const backup = await repo.exportAll();
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = backupFilename();
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Send the backup to someone (their coach): the phone's share sheet with the file attached (LINE, mail, AirDrop…),
 * or a plain download where sharing files is not supported. Returns how it went.
 */
export async function shareData(update: (p: Partial<Settings>) => Promise<void>): Promise<"shared" | "downloaded" | "cancelled"> {
  await update({ lastBackupAt: new Date().toISOString() });
  const backup = await repo.exportAll();
  const file = new File([JSON.stringify(backup)], backupFilename(), { type: "application/json" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "GreenCoach" }); return "shared"; }
    catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
