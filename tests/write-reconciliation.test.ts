import assert from "node:assert/strict";
import { test } from "node:test";
import { createCodeRunner, type AuditRecord } from "../src/index.ts";
import { writeDisposition } from "../examples/write-reconciliation/reconcile.ts";

async function attempt(id: string, effects: string[], approved: boolean, reply: () => Promise<string>) {
  const runner = createCodeRunner({
    tools: { t: { save: () => { effects.push(id); return reply(); } } },
    policy: { write: ["t.save"], approve: () => approved, maxResultChars: 3, callTimeoutMs: 50 },
  });
  try {
    return await runner.run("async () => t.save({})");
  } finally {
    await runner.close();
  }
}

test("a rejected seven-character response does not replay the write", async () => {
  const effects: string[] = [];
  const run = await attempt("oversized", effects, true, async () => "saved");
  assert.match(run.error ?? "", /7 chars \(limit 3\)/);
  assert.equal(run.audit.length, 1);
  assert.equal(run.audit[0].outcome, "failed");
  assert.deepEqual(effects, ["oversized"]);

  const copy = structuredClone(run.audit[0]);
  assert.equal(writeDisposition(Object.freeze(copy)), "reconcile");
  assert.deepEqual(copy, run.audit[0]);
  assert.deepEqual(effects, ["oversized"]);
});

test("operation IDs separate equal sequences even when a record arrives late", async () => {
  const effects: string[] = [];
  const denied = await attempt("denied", effects, false, async () => "x");
  assert.deepEqual(effects, []);
  const saved = await attempt("saved", effects, true, async () => "x");
  assert.equal(saved.result, "x");
  const expired = await attempt("expired", effects, true, () => new Promise(() => {}));
  assert.equal(expired.audit[0].outcome, "unknown");
  assert.deepEqual([denied, saved, expired].map(run => run.audit.map(r => r.seq)), [[1], [1], [1]]);

  const records = new Map<string, AuditRecord>();
  records.set("denied", structuredClone(denied.audit[0]));
  records.set("expired", structuredClone(expired.audit[0]));
  assert.equal(writeDisposition(records.get("saved")), "reconcile");
  // Model late delivery without executing the operation again.
  records.set("saved", { ...saved.audit[0], afterExecutionEnd: true });
  assert.equal(writeDisposition(records.get("saved")), "reported-success");
  assert.equal(writeDisposition(records.get("denied")), "not-dispatched");
  assert.equal(writeDisposition(records.get("expired")), "reconcile");
  assert.equal(writeDisposition({ ...expired.audit[0], afterExecutionEnd: true }), "reconcile");
  assert.deepEqual(effects, ["saved", "expired"]);
});

test("only a completed, successful write reports success", () => {
  const record: AuditRecord = {
    seq: 1, provider: "t", tool: "save", kind: "write", decision: "allowed",
    durationMs: 1, argsChars: 2, outcome: "done", ok: true,
  };
  assert.equal(writeDisposition(record), "reported-success");
  assert.equal(writeDisposition({ ...record, ok: false }), "reconcile");
  assert.equal(writeDisposition({ ...record, kind: "read" }), "outside-write-scope");
});
