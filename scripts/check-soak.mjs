import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Infer the expected mix from the workload, independently of the reported totals.
function checkCounts(row, runs) {
  const expected = { ok: runs * 0.9, throw: Math.ceil(runs / 20), timeout: Math.floor(runs / 20) };
  assert.deepEqual(row.expectedCounts, expected);
  assert.deepEqual(row.outcomes, { ...expected, unexpected: 0 });
}

export function checkSoak(report, runs = 5_000) {
  assert.ok(Number.isSafeInteger(runs) && (runs === 50 || (runs > 0 && runs % 500 === 0)));
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.benchmark, "PooledWorkerExecutor sustained mixed load");
  assert.equal(report.status, "completed", "Benchmark incomplete or unexpected outcomes reported");
  assert.deepEqual(report.parameters, {
    runsPerConfiguration: runs, windowRuns: 500, size: 2, maxUses: [100, 1_000],
    timeoutMs: 75, killGraceMs: 1_000, idleMs: 0, prewarm: true,
  });
  assert.equal(report.methodology.smoke, runs === 50);
  assert.deepEqual(report.configurations.map(c => c.maxUses), [100, 1_000]);
  for (const c of report.configurations) {
    assert.equal(c.status, "completed");
    assert.equal(c.poolClosed, true);
    assert.deepEqual(c.fatalErrors, []);
    assert.deepEqual(c.unexpectedErrors, { count: 0, samples: [], omitted: 0 });
    assert.equal(c.requestedExecutions, runs);
    assert.equal(c.completedExecutions, runs);
    checkCounts(c, runs);
    assert.ok(Array.isArray(c.windows));
    assert.equal(c.windows.length, Math.ceil(runs / 500));
    for (const [index, w] of c.windows.entries()) {
      const size = Math.min(runs, 500);
      assert.equal(w.window, index + 1);
      assert.equal(w.executions, size);
      assert.equal(w.firstExecution, index * size + 1);
      assert.equal(w.lastExecution, (index + 1) * size);
      checkCounts(w, size);
    }
    assert.equal(c.trend.evaluated, runs > 500);
    assert.deepEqual(c.trend.alerts, []);
    if (runs > 500) {
      const first = c.windows[0];
      const last = c.windows.at(-1);
      for (const window of c.windows) {
        assert.ok(Number.isSafeInteger(window.memory.rssBytes) && window.memory.rssBytes > 0);
        assert.ok(Number.isFinite(window.latencyMs.p95) && window.latencyMs.p95 > 0);
      }
      const rss = last.memory.rssBytes / first.memory.rssBytes;
      const latencyP95 = last.latencyMs.p95 / first.latencyMs.p95;
      assert.deepEqual(c.trend.thresholds, { rss: 1.5, latencyP95: 2 });
      assert.deepEqual(c.trend.finalOverInitial, { rss, latencyP95 });
      assert.ok(rss <= 1.5 && latencyP95 <= 2, "Measured trend exceeds pool thresholds");
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , path, count] = process.argv;
    if (!path || process.argv.length > 4) throw new Error("Usage: check-soak.mjs REPORT.json [runs-per-configuration]");
    const runs = count === undefined ? 5_000 : Number(count);
    checkSoak(JSON.parse(readFileSync(path, "utf8")), runs);
    console.log("Verified both configurations (%d runs each). %s", runs, runs > 500 ? "Trend checks passed." : "No trend assessed.");
  } catch (error) {
    console.error("Soak check failed:", error.message);
    process.exitCode = 1;
  }
}
