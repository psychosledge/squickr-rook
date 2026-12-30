import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import type { HandDecision } from "@rook/engine";
import type { MisplaySaveStatus } from "@/store/gameStore.types";
import { getCardDisplay } from "@/utils/cardDisplay";
import { decisionKey } from "@/utils/flaggablePlays";
import type { FlaggablePlays, PlayDecision } from "@/utils/flaggablePlays";
import { getSeatLabel } from "@/utils/seatLabel";
import styles from "./ReportMisplayOverlay.module.css";

const CONFIRMATION_MS = 1500;

const SAVE_ERRORS: Partial<Record<MisplaySaveStatus, string>> = {
  "not-stored": "Your phone couldn't store this report. Try again or cancel.",
  "not-rebuildable": "This play can't be saved as a report. Pick another or cancel.",
};

export type ReportMisplayOverlayProps = {
  plays: FlaggablePlays;
  saveStatus: MisplaySaveStatus;
  onSave: (flagged: HandDecision, note: string) => void;
  onClose: () => void;
};

export default function ReportMisplayOverlay({ plays, saveStatus, onSave, onClose }: ReportMisplayOverlayProps) {
  const [picked, setPicked] = useState<PlayDecision | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (saveStatus !== "saved") return;
    const timer = setTimeout(onClose, CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [saveStatus, onClose]);

  function handleSave() {
    if (picked !== null) onSave(picked, note);
  }

  return (
    <ReportMisplayView
      plays={plays}
      saveStatus={saveStatus}
      picked={picked}
      note={note}
      onPick={setPicked}
      onNoteChange={(text) => setNote(text.slice(0, MAX_MISPLAY_NOTE_LENGTH))}
      onSave={handleSave}
      onCancel={onClose}
    />
  );
}

export type ReportMisplayViewProps = {
  plays: FlaggablePlays;
  saveStatus: MisplaySaveStatus;
  picked: PlayDecision | null;
  note: string;
  onPick: (play: PlayDecision) => void;
  onNoteChange: (note: string) => void;
  onSave: () => void;
  onCancel: () => void;
};

export function ReportMisplayView({
  plays,
  saveStatus,
  picked,
  note,
  onPick,
  onNoteChange,
  onSave,
  onCancel,
}: ReportMisplayViewProps) {
  if (saveStatus === "saved") {
    return (
      <Dialog>
        <p className={styles.message} role="status">Report saved</p>
      </Dialog>
    );
  }

  const hasPreviousPlays = plays.previous.length > 0;
  const hasPlays = plays.current.length > 0 || hasPreviousPlays;
  const saveError = SAVE_ERRORS[saveStatus];

  return (
    <Dialog>
      <h2 className={styles.title}>Report misplay</h2>
      <p className={styles.message}>The game is paused.</p>

      {hasPlays ? (
        <>
          <PlayGroup title="Current trick" plays={plays.current} picked={picked} onPick={onPick} />
          {hasPreviousPlays && (
            <PlayGroup title="Previous trick" plays={plays.previous} picked={picked} onPick={onPick} />
          )}
          <NoteField note={note} onNoteChange={onNoteChange} />
        </>
      ) : (
        <p className={styles.message}>There is nothing to report yet.</p>
      )}

      {saveError && <p className={styles.error} role="alert">{saveError}</p>}

      <div className={styles.actions}>
        {hasPlays && (
          <button className={styles.btn} disabled={picked === null} onClick={onSave}>Save</button>
        )}
        <button className={`${styles.btn} ${styles.cancelBtn}`} onClick={onCancel}>Cancel</button>
      </div>
    </Dialog>
  );
}

function Dialog({ children }: { children: ReactNode }) {
  return (
    <div className={styles.overlay}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label="Report misplay">
        {children}
      </div>
    </div>
  );
}

type PlayGroupProps = {
  title: string;
  plays: PlayDecision[];
  picked: PlayDecision | null;
  onPick: (play: PlayDecision) => void;
};

function PlayGroup({ title, plays, picked, onPick }: PlayGroupProps) {
  const pickedKey = picked && decisionKey(picked);
  return (
    <fieldset className={styles.group}>
      <legend className={styles.groupTitle}>{title}</legend>
      {plays.length === 0 && <p className={styles.empty}>No bot has played yet.</p>}
      {plays.map((play) => (
        <label key={decisionKey(play)} className={styles.choice}>
          <input
            type="radio"
            name="flagged-play"
            checked={decisionKey(play) === pickedKey}
            onChange={() => onPick(play)}
          />
          {describePlay(play)}
        </label>
      ))}
    </fieldset>
  );
}

type NoteFieldProps = {
  note: string;
  onNoteChange: (note: string) => void;
};

function NoteField({ note, onNoteChange }: NoteFieldProps) {
  return (
    <>
      <label className={styles.note}>
        Note (optional)
        <textarea
          className={styles.noteText}
          rows={3}
          maxLength={MAX_MISPLAY_NOTE_LENGTH}
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
        />
      </label>
      <p className={styles.counter}>{`${note.length}/${MAX_MISPLAY_NOTE_LENGTH}`}</p>
    </>
  );
}

function describePlay({ seat, cardId }: PlayDecision): string {
  const { colorName, label } = getCardDisplay(cardId);
  const card = cardId === "ROOK" ? "the Rook" : `${colorName} ${label}`;
  return `${getSeatLabel(seat)} played ${card}`;
}
