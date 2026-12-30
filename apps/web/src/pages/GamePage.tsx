import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useGameStore } from "@/store/gameStore";
import ScoreBar from "@/components/ScoreBar/ScoreBar";
import GameTable from "@/components/GameTable/GameTable";
import NestOverlay from "@/components/NestOverlay/NestOverlay";
import TrumpPicker from "@/components/TrumpPicker/TrumpPicker";
import BiddingOverlay from "@/components/BiddingOverlay/BiddingOverlay";
import HandResultOverlay from "@/components/HandResultOverlay/HandResultOverlay";
import GameOverScreen from "@/components/GameOverScreen/GameOverScreen";
import AnnouncementBanner from "@/components/AnnouncementBanner/AnnouncementBanner";
import HandHistoryModal from "@/components/HandHistoryModal/HandHistoryModal";
import LastTrickOverlay from "@/components/LastTrickOverlay/LastTrickOverlay";
import ReportMisplayOverlay from "@/components/ReportMisplayOverlay/ReportMisplayOverlay";
import WaitingReportsButton from "@/components/WaitingReports/WaitingReportsButton";
import WaitingReportsList from "@/components/WaitingReports/WaitingReportsList";
import type { GameState } from "@rook/engine";
import { flagScreenContent } from "@/utils/flagScreenContent";
import { sortHand } from "@/utils/sortHand";
import { buildDifficultyLabels, buildSeatNames } from "@/utils/seatLabel";
import { buildHandHistoryRows } from "@/utils/handHistory";
import styles from "./GamePage.module.css";

export default function GamePage() {
  const navigate = useNavigate();
  const { key: locationKey } = useLocation();
  const gameState = useGameStore((s) => s.gameState);
  const overlay = useGameStore((s) => s.overlay);
  const humanPlayCard = useGameStore((s) => s.humanPlayCard);
  const humanSelectTrump = useGameStore((s) => s.humanSelectTrump);
  const resetGame = useGameStore((s) => s.resetGame);
  const humanPlaceBid = useGameStore((s) => s.humanPlaceBid);
  const humanPassBid = useGameStore((s) => s.humanPassBid);
  const humanShootMoon = useGameStore((s) => s.humanShootMoon);
  const historyModalOpen = useGameStore((s) => s.historyModalOpen);
  const openHistoryModal = useGameStore((s) => s.openHistoryModal);
  const closeHistoryModal = useGameStore((s) => s.closeHistoryModal);
  const biddingThinkingSeat = useGameStore((s) => s.biddingThinkingSeat);
  const announcement = useGameStore((s) => s.announcement);
  const clearAnnouncement = useGameStore((s) => s.clearAnnouncement);
  const closeFlagScreen = useGameStore((s) => s.closeFlagScreen);

  const [showLastTrick, setShowLastTrick] = useState(false);
  const handNumber = useGameStore((s) => s.gameState?.handNumber ?? 0);

  // Redirect to lobby if no game active
  useEffect(() => {
    if (!gameState) void navigate("/");
  }, [gameState, navigate]);

  // Reset last trick overlay when a new hand begins
  useEffect(() => {
    setShowLastTrick(false);
  }, [handNumber]);

  // A back gesture can change the history entry while this page stays mounted
  useEffect(() => closeFlagScreen, [locationKey, closeFlagScreen]);

  if (!gameState) return null;

  const canShowLastTrick =
    gameState.completedTricks.length > 0 &&
    (gameState.phase === "playing" ||
     gameState.phase === "scoring" ||
     overlay === "hand-result");

  function handlePlayAgain() {
    resetGame();
    void navigate("/");
  }

  return (
    <div className={styles.page}>
      <ScoreBar
        gameState={gameState}
        onOpenHistory={openHistoryModal}
        onOpenLastTrick={canShowLastTrick ? () => setShowLastTrick(true) : undefined}
      />

      <AnnouncementBanner announcement={announcement} clearAnnouncement={clearAnnouncement} />

      {historyModalOpen && (
        <HandHistoryModal
          rows={buildHandHistoryRows(gameState.handHistory, undefined, buildSeatNames(gameState.players))}
          onClose={closeHistoryModal}
        />
      )}

      {/* humanSeat omitted — BiddingOverlay defaults to "N", which is always correct in solo play */}
      {overlay === "bidding" && (
        <BiddingOverlay
          gameState={gameState}
          onPlaceBid={humanPlaceBid}
          onPass={humanPassBid}
          onShootMoon={humanShootMoon}
        />
      )}

      {overlay === "trump" && (
        <TrumpPicker onSelect={humanSelectTrump} />
      )}

      <GameTable gameState={gameState} onPlayCard={humanPlayCard} difficultyLabels={buildDifficultyLabels(gameState.players)} biddingThinkingSeat={biddingThinkingSeat} />

      <GameOverlayLayer
        gameState={gameState}
        showLastTrick={showLastTrick}
        onCloseLastTrick={() => setShowLastTrick(false)}
        onPlayAgain={handlePlayAgain}
      />
    </div>
  );
}

export type GameOverlayLayerProps = {
  gameState: GameState;
  showLastTrick: boolean;
  onCloseLastTrick: () => void;
  onPlayAgain: () => void;
};

/** The overlays that render after the table. */
export function GameOverlayLayer({ gameState, showLastTrick, onCloseLastTrick, onPlayAgain }: GameOverlayLayerProps) {
  const overlay = useGameStore((s) => s.overlay);
  const pendingDiscards = useGameStore((s) => s.pendingDiscards);
  const pendingHandScore = useGameStore((s) => s.pendingHandScore);
  const toggleDiscard = useGameStore((s) => s.toggleDiscard);
  const confirmDiscards = useGameStore((s) => s.confirmDiscards);
  const acknowledgeHandResult = useGameStore((s) => s.acknowledgeHandResult);
  const gameOverReason = useGameStore((s) => s.gameOverReason);
  const historyModalOpen = useGameStore((s) => s.historyModalOpen);
  const misplayReportsEnabled = useGameStore((s) => s.misplayReportsEnabled);
  const flagScreenOpen = useGameStore((s) => s.flagScreenOpen);
  const openFlagScreen = useGameStore((s) => s.openFlagScreen);
  const eventLog = useGameStore((s) => s.eventLog);
  const misplaySaveStatus = useGameStore((s) => s.misplaySaveStatus);
  const saveMisplayReport = useGameStore((s) => s.saveMisplayReport);
  const closeFlagScreen = useGameStore((s) => s.closeFlagScreen);

  const [waitingListOpen, setWaitingListOpen] = useState(false);

  const seatNames = buildSeatNames(gameState.players);
  const waitingReports = <WaitingReportsButton onOpen={() => setWaitingListOpen(true)} />;
  const flagButtonClass = historyModalOpen || overlay === "hand-result"
    ? `${styles.flagButton} ${styles.flagButtonCorner}`
    : styles.flagButton;

  return (
    <>
      {overlay === "nest" && (
        <NestOverlay
          hand={sortHand(gameState.hands["N"] ?? [], gameState.trump).filter((c) => c !== "ROOK")}
          nestCardIds={gameState.originalNest}
          pendingDiscards={pendingDiscards}
          onToggleDiscard={toggleDiscard}
          onConfirm={confirmDiscards}
          bidAmount={gameState.bidAmount}
          shotMoon={gameState.shotMoon}
        />
      )}

      {overlay === "hand-result" && pendingHandScore && (
        <HandResultOverlay
          score={pendingHandScore}
          runningScores={gameState.scores}
          onContinue={acknowledgeHandResult}
          handHistory={gameState.handHistory}
          seatNames={seatNames}
          waitingReports={waitingReports}
        />
      )}

      {overlay === "game-over" && gameState.winner && (
        <GameOverScreen
          winner={gameState.winner}
          finalScores={gameState.scores}
          reason={gameOverReason ?? "threshold-reached"}
          onPlayAgain={onPlayAgain}
          handHistory={gameState.handHistory}
          seatNames={seatNames}
          waitingReports={waitingReports}
        />
      )}

      {showLastTrick && gameState.completedTricks.length > 0 && (
        <LastTrickOverlay
          lastTrick={gameState.completedTricks[gameState.completedTricks.length - 1]!}
          trump={gameState.trump}
          humanSeat="N"
          seatNames={seatNames}
          onClose={onCloseLastTrick}
        />
      )}

      {misplayReportsEnabled && !flagScreenOpen && overlay !== "game-over" && (
        <button className={flagButtonClass} aria-label="Report misplay" onClick={openFlagScreen}>
          🚩
        </button>
      )}

      {flagScreenOpen && (
        <ReportMisplayOverlay
          {...flagScreenContent({ eventLog, gameState, overlay, pendingHandScore })}
          saveStatus={misplaySaveStatus}
          onSave={saveMisplayReport}
          onClose={closeFlagScreen}
        />
      )}

      {waitingListOpen && <WaitingReportsList onClose={() => setWaitingListOpen(false)} />}
    </>
  );
}
