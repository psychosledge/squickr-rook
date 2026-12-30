import type { StateCreator } from "zustand";
import { createMisplayReport } from "@rook/engine";
import type { HandDecision, MisplayReport } from "@rook/engine";
import { handUnderReview } from "@/utils/handUnderReview";
import type { AppActions, AppState, AppStore } from "./gameStore.types";
import { useMisplayReportStore } from "./misplayReportStore";

type MisplayReportActions = Pick<AppActions, "saveMisplayReport">;

type ReportEntry = { ok: true; gameId: string; report: MisplayReport } | { ok: false; error: string };

export const createMisplayReportActions: StateCreator<AppStore, [], [], MisplayReportActions> = (set, get) => ({
  saveMisplayReport: (flagged, note) => {
    const { flagScreenOpen, misplaySaveStatus } = get();
    if (!flagScreenOpen || misplaySaveStatus === "saved") return;

    const entry = buildReportEntry(get(), flagged, note);
    if (!entry.ok) {
      console.error("Misplay report failed:", entry.error);
      set({ misplaySaveStatus: "not-rebuildable" });
      return;
    }

    const isStored = useMisplayReportStore.getState().add({ gameId: entry.gameId, report: entry.report });
    set({ misplaySaveStatus: isStored ? "saved" : "not-stored" });
  },
});

function buildReportEntry(state: AppState, flagged: HandDecision, note: string): ReportEntry {
  const { gameId } = state;
  if (gameId === null) return { ok: false, error: "There is no game to report on." };

  const review = handUnderReview(state);
  if (review === null) return { ok: false, error: "The event log doesn't hold this hand." };

  const created = createMisplayReport({ hand: review.hand, flagged, appVersion: __APP_VERSION__, note });
  return created.ok ? { ok: true, gameId, report: created.report } : created;
}
