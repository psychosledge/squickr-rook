import { useNavigate } from "react-router";
import { useGameStore } from "@/store/gameStore";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import styles from "./LobbyPage.module.css";

export default function LobbyPage() {
  const navigate = useNavigate();
  const gameInProgress = useGameStore((s) => s.gameState !== null && s.overlay !== "game-over");
  const waitingCount = useMisplayReportStore((s) => s.saved.length);

  function handleContinue() {
    void navigate("/game");
  }

  function handleNewGame() {
    void navigate("/setup");
  }

  function handleOnline() {
    void navigate("/online");
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Squickr Rook</h1>
      <p className={styles.subtitle}>2v2 trick-taking card game</p>

      {gameInProgress && (
        <button className={styles.startBtn} onClick={handleContinue}>
          Continue
        </button>
      )}
      <button className={styles.startBtn} onClick={handleNewGame}>
        New Game
      </button>
      <button className={styles.onlineBtn} onClick={handleOnline}>
        Play Online
      </button>
      {waitingCount > 0 && (
        <p className={styles.waiting}>
          {`${waitingCount} misplay ${waitingCount === 1 ? "report" : "reports"} waiting`}
        </p>
      )}
      <span className={styles.version}>v{__APP_VERSION__}</span>
    </div>
  );
}
