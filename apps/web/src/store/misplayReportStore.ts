import { create } from "zustand";
import { nanoid } from "nanoid";
import { formatMisplayReport, parseMisplayReport } from "@rook/engine";
import type { MisplayReport } from "@rook/engine";

const KEY_PREFIX = "rookMisplayReport:";

export type SavedMisplayReport = {
  id: string;
  savedAt: number;
  gameId: string;
  report: MisplayReport;
};

export type MisplayReportStore = {
  /** Oldest first. */
  saved: SavedMisplayReport[];
  unreadableIds: string[];
  /** Returns false when storage refuses the report. */
  add: (entry: Pick<SavedMisplayReport, "gameId" | "report">) => boolean;
  /** Returns false when storage refuses the change. */
  remove: (id: string) => boolean;
};

export const useMisplayReportStore = create<MisplayReportStore>((set) => {
  function changeStorage(change: () => void): boolean {
    try {
      change();
    } catch {
      return false;
    }
    set(readStoredReports());
    return true;
  }

  return {
    ...readStoredReports(),

    add: ({ gameId, report }) =>
      changeStorage(() => {
        const entry = { savedAt: Date.now(), gameId, text: formatMisplayReport(report) };
        localStorage.setItem(KEY_PREFIX + nanoid(), JSON.stringify(entry));
      }),

    remove: (id) => changeStorage(() => localStorage.removeItem(KEY_PREFIX + id)),
  };
});

function readStoredReports(): Pick<MisplayReportStore, "saved" | "unreadableIds"> {
  const saved: SavedMisplayReport[] = [];
  const unreadableIds: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(KEY_PREFIX)) continue;
      const id = key.slice(KEY_PREFIX.length);
      const report = readEntry(id, localStorage.getItem(key));
      if (report === null) unreadableIds.push(id);
      else saved.push(report);
    }
  } catch {
    return { saved: [], unreadableIds: [] };
  }
  saved.sort((a, b) => a.savedAt - b.savedAt);
  return { saved, unreadableIds };
}

function readEntry(id: string, value: string | null): SavedMisplayReport | null {
  try {
    const { savedAt, gameId, text } = JSON.parse(value ?? "") as Record<string, unknown>;
    if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null;
    if (typeof gameId !== "string" || typeof text !== "string") return null;
    const parsed = parseMisplayReport(text);
    return parsed.ok ? { id, savedAt, gameId, report: parsed.report } : null;
  } catch {
    return null;
  }
}
