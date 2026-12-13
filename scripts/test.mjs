import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = readdirSync(new URL("../tests/", import.meta.url))
  .filter((name) => name.endsWith(".test.ts") && name !== "package.test.ts")
  .sort().map((name) => `tests/${name}`);
// Each file can already spawn several workers. Running files concurrently makes
// unrelated CPU/heap stress tests consume the wall-clock budgets of policy tests.
// Keep per-file isolation, all assertions, watchdogs and in-test concurrency.
if (files.length === 0) throw new Error("No runtime tests found");
const run = spawnSync(process.execPath, ["--test", "--test-concurrency=1", ...files], { cwd: root, stdio: "inherit" });
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
