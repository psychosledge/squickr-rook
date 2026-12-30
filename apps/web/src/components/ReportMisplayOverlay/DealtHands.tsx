import { OFFLINE_PLAYER_NAMES } from "@rook/engine";
import type { CardId } from "@rook/engine";
import { getCardDisplay } from "@/utils/cardDisplay";
import { bidLabel, describeCard } from "@/utils/decisionText";
import type { FinishedHand } from "@/utils/flagScreenContent";
import { teamDisplay } from "@/utils/seatLabel";
import styles from "./DealtHands.module.css";

export default function DealtHands({ startingScores, seats }: FinishedHand) {
  const [nsScore, ewScore] = (["NS", "EW"] as const).map(
    (team) => `${teamDisplay(team, OFFLINE_PLAYER_NAMES)} ${startingScores[team]}`,
  );
  return (
    <section className={styles.hands}>
      <h3 className={styles.title}>Dealt hands</h3>
      <p className={styles.scores}>{`Scores at the start: ${nsScore}, ${ewScore}`}</p>
      {seats.map(({ seat, cards, bids, forcedBid }) => (
        <div key={seat}>
          <p className={styles.seat}>
            <strong>{OFFLINE_PLAYER_NAMES[seat]}</strong>
            <span>{describeBids({ bids, forcedBid })}</span>
          </p>
          <div className={styles.cards}>
            {cards.map((cardId) => <CardChip key={cardId} cardId={cardId} />)}
          </div>
        </div>
      ))}
    </section>
  );
}

function CardChip({ cardId }: { cardId: CardId }) {
  const { label, colorName, bgColor, borderColor, textColor } = getCardDisplay(cardId);
  return (
    <div
      className={styles.card}
      style={{ backgroundColor: bgColor, borderColor, color: textColor }}
      role="img"
      aria-label={describeCard(cardId)}
    >
      <span className={styles.rank}>{label}</span>
      <span>{colorName[0]}</span>
    </div>
  );
}

function describeBids({ bids, forcedBid }: Pick<FinishedHand["seats"][number], "bids" | "forcedBid">): string {
  const forced = forcedBid === null ? [] : [`Forced to bid ${forcedBid}`];
  return [...bids.map(bidLabel), ...forced].join(", ");
}
