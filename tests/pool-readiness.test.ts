import assert from "node:assert/strict";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { PooledWorkerExecutor, createCodeRunner, createDefaultExecutor, WorkerExecutor } from "code-dope";

test("pool: bounded admission rejects excess work without calling tools and drains FIFO", async () => {
  let calls = 0;
  const runner = createCodeRunner({
    isolation: "pool", executor: { size: 1, maxQueue: 1 },
    tools: { svc: { read: () => ++calls } }, policy: { read: ["read"] },
  });
  try {
    const read = () => runner.run("async () => svc.read({})");
    const [first, next, excess] = await Promise.all([read(), read(), read()]);
    assert.match(excess.error ?? "", /queue is full/);
    assert.deepEqual(excess.audit, []);
    assert.deepEqual([first.result, next.result, calls], [1, 2, 2]);
    assert.equal((await read()).result, 3);
  } finally { await runner.close(); }
});

test("pool: startup has its own deadline and no hidden retry or tool effect", async (t) => {
  const original = Worker.prototype.emit;
  let suppress = true;
  t.mock.method(Worker.prototype, "emit", function (this: Worker, event: string | symbol, ...args: unknown[]) {
    if (suppress && event === "message" && (args[0] as { type?: string }).type === "ready") return true;
    return original.call(this, event, ...args);
  });
  const pool = new PooledWorkerExecutor({ size: 1, maxQueue: 0, startupTimeoutMs: 1500, timeoutMs: 3000 });
  let calls = 0;
  try {
    const run = () => pool.execute("async () => codemode.read({})", { read: async () => ++calls });
    const first = run();
    assert.match((await run()).error ?? "", /queue is full/);
    assert.match((await first).error ?? "", /startup timed out after 1500ms/);
    assert.equal(calls, 0);
    assert.equal(pool.stats.spawned, 1);
    assert.equal(pool.stats.alive, 0);
    suppress = false;
  } finally { await pool.close(); }
});

test("pool: a delayed ready signal does not consume the guest budget", async (t) => {
  const original = Worker.prototype.emit;
  t.mock.method(Worker.prototype, "emit", function (this: Worker, event: string | symbol, ...args: unknown[]) {
    if (event === "message" && (args[0] as { type?: string }).type === "ready") {
      setTimeout(() => original.call(this, event, ...args), 650);
      return true;
    }
    return original.call(this, event, ...args);
  });
  const pool = new PooledWorkerExecutor({ size: 1, startupTimeoutMs: 5000, timeoutMs: 400, killGraceMs: 100 });
  try {
    assert.equal((await pool.execute("async () => 42", {})).result, 42);
    assert.match((await pool.execute("async () => { while (true) {} }", {})).error ?? "", /timed out after 400ms/);
  } finally { await pool.close(); }
});

test("pool: validate limits before spawning and keep the default executor unchanged", () => {
  for (const n of [0, -1, 0.5, NaN, Infinity, 2 ** 31]) {
    assert.throws(() => new PooledWorkerExecutor({ prewarm: false, startupTimeoutMs: n }), /startupTimeoutMs/);
  }
  for (const n of [-1, 0.5, NaN, Infinity]) {
    assert.throws(() => new PooledWorkerExecutor({ prewarm: false, maxQueue: n }), /maxQueue/);
  }
  assert.ok(createDefaultExecutor() instanceof WorkerExecutor);
});
