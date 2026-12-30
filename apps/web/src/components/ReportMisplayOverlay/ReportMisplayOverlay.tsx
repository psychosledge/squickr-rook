import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import type { HandDecision } from "@rook/engine";
import type { MisplaySaveStatus } from "@/store/gameStore.types";
import { describeDecision } from "@/utils/decisionText";
import { decisionKey } from "@/utils/flagScreenContent";
import type { DecisionGroup, FlagScreenContent } from "@/utils/flagScreenContent";
import DealtHands from "./DealtHands";
import styles from "./ReportMisplayOverlay.module.css";

const CONFIRMATION_MS = 1500;

const SAVE_ERRORS: Partial<Record<MisplaySaveStatus, string>> = {
  "not-stored": "Your phone couldn't store this report. Try again or cancel.",
  "not-rebuildable": "This choice can't be saved as a report. Pick another or cancel.",
};

export type ReportMisplayOverlayProps = FlagScreenContent & {
  saveStatus: MisplaySaveStatus;
  onSave: (flagged: HandDecision, note: string) => void;
  onClose: () => void;
};

export default function ReportMisplayOverlay({
  decisionGroups,
  finishedHand,
  saveStatus,
  onSave,
  onClose,
}: ReportMisplayOverlayProps) {
  const [picked, setPicked] = useState<HandDecision | null>(null);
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
      decisionGroups={decisionGroups}
      finishedHand={finishedHand}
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

export type ReportMisplayViewProps = FlagScreenContent & {
  saveStatus: MisplaySaveStatus;
  picked: HandDecision | null;
  note: string;
  onPick: (decision: HandDecision) => void;
  onNoteChange: (note: string) => void;
  onSave: () => void;
  onCancel: () => void;
};

export function ReportMisplayView({
  decisionGroups,
  finishedHand,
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

  const hasDecisions = decisionGroups.length > 0;
  const saveError = SAVE_ERRORS[saveStatus];

  return (
    <Dialog>
      <h2 className={styles.title}>Report misplay</h2>
      <p className={styles.message}>The game is paused.</p>

      {finishedHand && <DealtHands {...finishedHand} />}

      <DecisionForm
        decisionGroups={decisionGroups}
        picked={picked}
        note={note}
        onPick={onPick}
        onNoteChange={onNoteChange}
      />

      {saveError && <p className={styles.error} role="alert">{saveError}</p>}

      <div className={styles.actions}>
        {hasDecisions && (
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

type DecisionFormProps = Pick<
  ReportMisplayViewProps,
  "decisionGroups" | "picked" | "note" | "onPick" | "onNoteChange"
>;

function DecisionForm({ decisionGroups, picked, note, onPick, onNoteChange }: DecisionFormProps) {
  if (decisionGroups.length === 0) return <p className={styles.message}>There is nothing to report yet.</p>;

  return (
    <>
      {decisionGroups.map((group) => (
        <DecisionFieldset key={group.title} {...group} picked={picked} onPick={onPick} />
      ))}
      <NoteField note={note} onNoteChange={onNoteChange} />
    </>
  );
}

type DecisionFieldsetProps = DecisionGroup & {
  picked: HandDecision | null;
  onPick: (decision: HandDecision) => void;
};

function DecisionFieldset({ title, decisions, picked, onPick }: DecisionFieldsetProps) {
  const pickedKey = picked && decisionKey(picked);
  return (
    <fieldset className={styles.group}>
      <legend className={styles.groupTitle}>{title}</legend>
      {decisions.length === 0 && <p className={styles.empty}>No bot has played yet.</p>}
      {decisions.map((decision) => (
        <label key={decisionKey(decision)} className={styles.choice}>
          <input
            type="radio"
            name="flagged-decision"
            checked={decisionKey(decision) === pickedKey}
            onChange={() => onPick(decision)}
          />
          {describeDecision(decision)}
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
