import { useMisplayReportStore } from "@/store/misplayReportStore";
import styles from "./WaitingReportsButton.module.css";

type Props = { onOpen: () => void };

export default function WaitingReportsButton({ onOpen }: Props) {
  const waitingCount = useMisplayReportStore((s) => s.saved.length);
  if (waitingCount === 0) return null;

  return (
    <button className={styles.btn} onClick={onOpen}>
      {`${waitingCount} misplay ${waitingCount === 1 ? "report" : "reports"} waiting`}
    </button>
  );
}
