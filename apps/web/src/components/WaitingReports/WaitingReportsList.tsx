import { useState } from "react";
import { useGameStore } from "@/store/gameStore";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import type { SavedMisplayReport } from "@/store/misplayReportStore";
import { summarizeFlagged } from "@/utils/decisionText";
import { isHandInPlay } from "@/utils/handInPlay";
import { misplayIssueUrl } from "@/utils/misplayIssueUrl";
import styles from "./WaitingReportsList.module.css";

type RemovalKind = "sent" | "delete";

type Removal = { id: string; kind: RemovalKind };

const REMOVAL_TEXT: Record<RemovalKind, { label: string; question: string }> = {
  sent: { label: "Mark as sent", question: "Mark this report as sent? It will be removed from your phone." },
  delete: { label: "Delete", question: "Delete this report? It can't be recovered." },
};

type Props = { onClose: () => void };

export default function WaitingReportsList({ onClose }: Props) {
  const saved = useMisplayReportStore((s) => s.saved);
  const unreadableIds = useMisplayReportStore((s) => s.unreadableIds);
  const gameId = useGameStore((s) => s.gameId);
  const gameState = useGameStore((s) => s.gameState);
  const removalProps = useRemovalProps();

  return (
    <div className={styles.overlay}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label="Waiting reports">
        <div className={styles.header}>
          <h2 className={styles.title}>Waiting reports</h2>
          <button className={styles.btn} onClick={onClose}>Close</button>
        </div>
        <p>Submitted reports and notes are public. After you submit one on GitHub, mark it as sent.</p>

        {saved.length + unreadableIds.length === 0 && <p>No reports are waiting.</p>}
        <ul className={styles.list}>
          {saved.map((entry) => (
            <li key={entry.id} className={styles.item}>
              <ReportDetails {...entry} />
              <SendControl entry={entry} isInPlay={isHandInPlay(entry, { gameId, gameState })} />
              <RemovalControls {...removalProps(entry.id)} kinds={["sent", "delete"]} />
            </li>
          ))}
          {unreadableIds.map((id) => (
            <li key={id} className={styles.item}>
              <p className={styles.summary}>This report can't be read.</p>
              <RemovalControls {...removalProps(id)} kinds={["delete"]} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function useRemovalProps() {
  const remove = useMisplayReportStore((s) => s.remove);
  const [asking, setAsking] = useState<Removal | null>(null);
  const [refusedId, setRefusedId] = useState<string | null>(null);

  function handleConfirm({ id }: Removal) {
    setRefusedId(remove(id) ? null : id);
    setAsking(null);
  }

  return (id: string) => ({
    id,
    asking,
    isRefused: refusedId === id,
    onAsk: setAsking,
    onConfirm: handleConfirm,
    onCancel: () => setAsking(null),
  });
}

function ReportDetails({ report, savedAt }: Pick<SavedMisplayReport, "report" | "savedAt">) {
  const savedTime = new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <>
      <p className={styles.summary}>{summarizeFlagged(report)}</p>
      <p className={styles.savedTime}>{`Saved ${savedTime}`}</p>
      {report.note !== null && <p className={styles.note}>{report.note}</p>}
    </>
  );
}

function SendControl({ entry, isInPlay }: { entry: SavedMisplayReport; isInPlay: boolean }) {
  if (isInPlay) return <button className={styles.btn} disabled>Available when this hand ends</button>;

  const url = misplayIssueUrl(entry.report);
  if (url === null) {
    return (
      <>
        <button className={styles.btn} disabled>Send</button>
        <p className={styles.error}>This report is too long to send.</p>
      </>
    );
  }
  return (
    <a className={`${styles.btn} ${styles.sendBtn}`} href={url} target="_blank" rel="noopener noreferrer">Send</a>
  );
}

type RemovalControlsProps = {
  id: string;
  kinds: RemovalKind[];
  asking: Removal | null;
  isRefused: boolean;
  onAsk: (removal: Removal) => void;
  onConfirm: (removal: Removal) => void;
  onCancel: () => void;
};

function RemovalControls({ id, kinds, asking, isRefused, onAsk, onConfirm, onCancel }: RemovalControlsProps) {
  if (asking?.id === id) {
    const { label, question } = REMOVAL_TEXT[asking.kind];
    return (
      <>
        <p className={styles.question}>{question}</p>
        <div className={styles.actions}>
          <button className={styles.btn} onClick={onCancel}>Cancel</button>
          <button className={`${styles.btn} ${styles.confirmBtn}`} onClick={() => onConfirm(asking)}>{label}</button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={styles.actions}>
        {kinds.map((kind) => (
          <button key={kind} className={styles.btn} disabled={asking !== null} onClick={() => onAsk({ id, kind })}>
            {REMOVAL_TEXT[kind].label}
          </button>
        ))}
      </div>
      {isRefused && (
        <p className={styles.error} role="alert">Your phone couldn't remove this report. Try again.</p>
      )}
    </>
  );
}
