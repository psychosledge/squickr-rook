import { expect, it, vi } from "vitest";
import { parseMisplayReport } from "../misplayReportText.js";
import { SAMPLE_REPORT } from "./playGame.js";

vi.mock("../deal.js", () => ({
  dealUntilValid: () => {
    throw new Error("a report must never be dealt again");
  },
}));

it("rebuilds a complete hand without dealing", () => {
  expect(parseMisplayReport(SAMPLE_REPORT)).toMatchObject({
    ok: true,
    report: { hand: { nest: ["B11", "R1", "R7", "G13", "G12"] } },
    position: { hands: { E: ["Y8", "Y9", "R12", "Y14", "G1", "Y6", "R7"] } },
  });
});
