import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { rebuildReport } from "./rebuildReport.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const { exitCode, stdout, stderr } = rebuildReport(process.argv.slice(2), repoRoot);
process.stdout.write(stdout);
process.stderr.write(stderr);
process.exitCode = exitCode;
