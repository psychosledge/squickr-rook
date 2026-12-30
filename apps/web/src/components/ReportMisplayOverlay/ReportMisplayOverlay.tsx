import styles from "./ReportMisplayOverlay.module.css";

type Props = { onCancel: () => void };

export default function ReportMisplayOverlay({ onCancel }: Props) {
  return (
    <div className={styles.overlay}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label="Report misplay">
        <h2 className={styles.title}>Report misplay</h2>
        <p className={styles.message}>The game is paused.</p>
        <button className={styles.btn} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
