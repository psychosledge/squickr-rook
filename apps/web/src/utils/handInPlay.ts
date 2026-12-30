import type { AppState } from "@/store/gameStore.types";
import type { SavedMisplayReport } from "@/store/misplayReportStore";

/** Whether the report's hand is still being played on the offline table. */
export function isHandInPlay(
  { gameId, report }: Pick<SavedMisplayReport, "gameId" | "report">,
  table: Pick<AppState, "gameId" | "gameState">,
): boolean {
  return (
    gameId === table.gameId &&
    report.hand.handNumber === table.gameState?.handNumber &&
    table.gameState.phase !== "finished"
  );
}
