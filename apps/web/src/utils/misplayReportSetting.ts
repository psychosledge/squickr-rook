const STORAGE_KEY = "rookReportMisplays";

export function readMisplayReportsEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeMisplayReportsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Saving is best-effort
  }
}
