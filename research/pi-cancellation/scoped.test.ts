import assert from "node:assert/strict";
import test from "node:test";
import { createCodeRunner, type AuditRecord } from "../../src/index.ts";
import { writeDisposition } from "../../examples/write-reconciliation/reconcile.ts";
import { runScoped } from "./scoped.ts";

function gate<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const save = "async () => await tools.save({ id: 1 })";
const approved = { write: ["save"], approve: () => true };

test("a pre-aborted request reaches neither approval nor dispatch", async () => {
  let attempts = 0;
  await assert.rejects(runScoped(save, {
    signal: AbortSignal.abort(),
    tools: { tools: { save: async () => ++attempts } },
    policy: { write: ["save"], approve: () => Boolean(++attempts) },
  }), { name: "AbortError" });
  assert.equal(attempts, 0);
});

test("an approval returned after external abort cannot dispatch", { timeout: 5000 }, async () => {
  const request = new AbortController();
  const pending = gate<AbortSignal>();
  const approval = gate<boolean>();
  let calls = 0;
  const result = runScoped(save, {
    signal: request.signal,
    tools: { tools: { save: async () => ++calls } },
    policy: { write: ["save"], approve: ({ signal }) => {
      pending.resolve(signal!);
      return approval.promise;
    } },
  });
  const signal = await pending.promise;
  request.abort();
  const cancelled = signal.aborted;
  approval.resolve(true);
  const { audit } = await result;
  assert.equal(cancelled, true);
  assert.equal(calls, 0);
  assert.equal(writeDisposition(audit[0]), "not-dispatched");
});

test("abort reaches an active call before release and blocks subsequent reads", { timeout: 5000 }, async () => {
  const request = new AbortController();
  const started = gate<AbortSignal>();
  const release = gate<void>();
  let reads = 0;
  const result = runScoped("async () => [await tools.save({}), await tools.read({})]", {
    signal: request.signal,
    tools: { tools: {
      save: async (_, { signal }) => {
        started.resolve(signal);
        await release.promise;
        return signal.aborted ? "stopped" : "saved";
      },
      read: async () => ++reads,
    } },
    policy: { ...approved, read: ["read"] },
  });
  const active = await started.promise;
  assert.equal(active.aborted, false);
  request.abort();
  assert.equal(active.aborted, true);
  release.resolve();
  const { error, audit } = await result;
  assert.equal(reads, 0);
  assert.ok(error);
  assert.equal(audit[0].outcome, "done");
  assert.equal(audit[1].outcome, "failed");
});

test("only the expired tool is aborted while its peer is still active", { timeout: 5000 }, async () => {
  const expired = gate<void>();
  const records: AuditRecord[] = [];
  let concurrent = false;
  let active = false;
  const result = await runScoped(`async () => Promise.all([
    tools.save({}).catch(() => "expired"), tools.peer({})
  ])`, {
    signal: new AbortController().signal,
    tools: { tools: {
      save: async (_, { signal }) => {
        active = true;
        signal.addEventListener("abort", () => expired.resolve(), { once: true });
        await expired.promise;
        active = false;
        return "stopped";
      },
      peer: async (_, { signal }) => {
        concurrent = active;
        await expired.promise;
        signal.throwIfAborted();
        return "unaffected";
      },
    } },
    policy: { ...approved, read: ["peer"], callTimeoutMs: 100, audit: r => records.push(r) },
  });
  assert.equal(concurrent, true);
  assert.deepEqual(result.result, ["expired", "unaffected"]);
  assert.deepEqual(records.map(r => [r.tool, r.outcome]), [["save", "unknown"], ["peer", "done"]]);
  assert.equal(writeDisposition(records[0]), "reconcile");
});

test("returning without await aborts the pending tool before its late audit", { timeout: 5000 }, async () => {
  const started = gate<AbortSignal>();
  const release = gate<void>();
  const late = gate<AuditRecord>();
  let effects = 0;
  const result = await runScoped(`async () => {
    void tools.save({}).catch(() => undefined);
    return await tools.ready({});
  }`, {
    signal: new AbortController().signal,
    tools: { tools: {
      save: async (_, { signal }) => {
        started.resolve(signal);
        await release.promise;
        signal.throwIfAborted();
        return ++effects;
      },
      ready: async () => { await started.promise; return "finished"; },
    } },
    policy: { ...approved, read: ["ready"], callTimeoutMs: 1500,
      audit: r => { if (r.tool === "save") late.resolve(r); },
    },
  });
  const aborted = (await started.promise).aborted;
  release.resolve();
  const record = await late.promise;
  assert.equal(result.result, "finished");
  assert.equal(aborted, true);
  assert.equal(effects, 0);
  assert.equal(record.afterExecutionEnd, true);
  assert.equal(record.outcome, "failed");
  assert.equal(writeDisposition(record), "reconcile");
});

for (const mode of ["baseline", "cooperative", "ignores abort"]) {
  test(`timeout: ${mode} records uncertainty without replay`, { timeout: 5000 }, async () => {
    const release = gate<void>();
    const settled = gate<boolean>();
    let calls = 0;
    let effects = 0;
    async function effect(signal?: AbortSignal) {
      calls++;
      await release.promise;
      const aborted = signal?.aborted === true;
      if (!aborted || mode === "ignores abort") effects++;
      settled.resolve(aborted);
      return effects;
    }
    const policy = { ...approved, callTimeoutMs: 30 };
    async function baseline() {
      const runner = createCodeRunner({ tools: { tools: { save: () => effect() } }, policy });
      try { return await runner.run(save); }
      finally { await runner.close(); }
    }
    const result = mode === "baseline" ? await baseline() : await runScoped(save, {
      signal: new AbortController().signal,
      tools: { tools: { save: (_, { signal }) => effect(signal) } },
      policy,
    });
    assert.equal(result.audit.length, 1);
    assert.equal(result.audit[0].outcome, "unknown");
    assert.equal(writeDisposition(result.audit[0]), "reconcile");
    assert.equal(effects, 0);
    release.resolve();
    assert.equal(await settled.promise, mode !== "baseline");
    assert.equal(effects, mode === "cooperative" ? 0 : 1);
    assert.equal(calls, 1);
  });
}

test("same-name overlap fails closed without dispatching a second effect", { timeout: 5000 }, async () => {
  let calls = 0;
  const release = gate<void>();
  const result = await runScoped(`async () => Promise.all([
    tools.save({}), tools.save({}).catch(() => "blocked")
  ])`, {
    signal: new AbortController().signal,
    tools: { tools: { save: async () => {
      calls++;
      await release.promise;
      return "saved";
    } } },
    policy: { ...approved, audit: r => { if (r.outcome === "failed") release.resolve(); } },
  });
  assert.deepEqual(result.result, ["saved", "blocked"]);
  assert.equal(calls, 1);
  assert.deepEqual(result.audit.map(r => r.outcome), ["failed", "done"]);
});

test("a fresh scope honors the call budget even after successful approval", async () => {
  let calls = 0;
  const result = await runScoped("async () => [await tools.save({}), await tools.save({})]", {
    signal: new AbortController().signal,
    tools: { tools: { save: async () => ++calls } },
    policy: { ...approved, maxCalls: 1 },
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.audit.map(writeDisposition), ["reported-success", "not-dispatched"]);
});
