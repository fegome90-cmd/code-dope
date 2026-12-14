import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkSoak } from "./check-soak.mjs";

const historical = JSON.parse(readFileSync(new URL("../bench/SOAK.json", import.meta.url), "utf8"));

test("the recorded completed retry satisfies the full report checks", () => {
  checkSoak(historical);
});

test("a shorter sample cannot satisfy the full run", () => {
  const sample = structuredClone(historical);
  sample.parameters.runsPerConfiguration = 50;
  sample.methodology.smoke = true;
  const counts = { ok: 45, throw: 3, timeout: 2 };
  for (const c of sample.configurations) {
    c.requestedExecutions = c.completedExecutions = 50;
    c.expectedCounts = counts;
    c.outcomes = { ...counts, unexpected: 0 };
    c.windows = [{ ...c.windows[0], executions: 50, lastExecution: 50, outcomes: c.outcomes, expectedCounts: counts }];
    c.trend = { evaluated: false, alerts: [] };
  }
  checkSoak(sample, 50);
  assert.throws(() => checkSoak(sample));
});

test("reject partial, duplicate, inconsistent and failed runs even with a successful process exit", () => {
  for (const change of [
    r => { r.status = "completed_with_unexpected_outcomes"; },
    r => { r.configurations = []; },
    r => { r.configurations[1] = r.configurations[0]; },
    r => { r.parameters.timeoutMs++; },
    (_, c) => { c.poolClosed = false; },
    (_, c) => { c.completedExecutions--; },
    (_, c) => { c.fatalErrors.push({ phase: "close" }); },
    (_, c) => { c.outcomes.unexpected++; },
    (_, c) => { c.outcomes.ok = c.expectedCounts.ok = 0; },
    (_, c) => { c.windows.pop(); },
    (_, c) => { c.windows[0].outcomes.unexpected++; },
    (_, c) => { c.trend.alerts.push({ metric: "rssBytes" }); },
    (_, c) => { c.trend.evaluated = false; },
    (_, c) => { c.windows[1].latencyMs.p95 = 0; },
    (_, c) => { c.trend.thresholds.rss = 3; },
    (_, c) => { c.windows.at(-1).memory.rssBytes = 2 * c.windows[0].memory.rssBytes; c.trend.finalOverInitial.rss = 2; },
    (_, c) => { c.windows.at(-1).latencyMs.p95 = 3 * c.windows[0].latencyMs.p95; c.trend.finalOverInitial.latencyP95 = 3; },
  ]) {
    const r = structuredClone(historical);
    change(r, r.configurations[1]);
    assert.throws(() => checkSoak(r), String(change));
  }
});

test("a startup interruption or parent kill cannot pass as a guest timeout", async () => {
  const { isGuestTimeout } = await import("../bench/soak-outcome.ts");
  assert.ok(isGuestTimeout("Execution timed out after 75ms (interrupted)", 75));
  assert.ok(isGuestTimeout("Execution timed out after 75ms", 75));
  for (const error of [
    "Sandbox worker failed to start: Prelude failed: interrupted",
    "Execution timed out after 75ms (worker terminated)",
    "Execution timed out after 1000ms",
    "Prelude failed: interrupted",
  ]) assert.equal(isGuestTimeout(error, 75), false);
});
