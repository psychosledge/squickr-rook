import { formatMisplayReport } from "@rook/engine";
import type { MisplayReport } from "@rook/engine";
import { summarizeFlagged } from "./decisionText";

const NEW_ISSUE_URL = "https://github.com/psychosledge/squickr-rook/issues/new";
const URL_LENGTH_LIMIT = 8000;

/** A link to a prefilled GitHub issue, or null when it would be too long. */
export function misplayIssueUrl(report: MisplayReport): string | null {
  const summary = summarizeFlagged(report);
  const title = encodeURIComponent(`Bot misplay: ${summary}`);
  const body = encodeURIComponent(`## ${summary}\n\n${formatMisplayReport(report)}`);
  const url = `${NEW_ISSUE_URL}?title=${title}&body=${body}`;
  return url.length < URL_LENGTH_LIMIT ? url : null;
}
