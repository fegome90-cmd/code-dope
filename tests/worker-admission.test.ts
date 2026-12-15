import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Worker } from "node:worker_threads";
import { PooledWorkerExecutor, WorkerExecutor, createDefaultExecutor } from "../src/index.ts";

// Intercept only the stop request. Real threads stay alive until the test releases them.
function holdStops(t: TestContext, reject = false) {
  const terminate = Worker.prototype.terminate;
  const held: Worker[] = [];
  const release = async () => {
    for (const worker of held.splice(0)) await terminate.call(worker);
  };
  t.mock.method(Worker.prototype, "terminate", function (this: Worker) {
    held.push(this);
    if (reject) return Promise.reject(new Error("synthetic private detail"));
    return new Promise<number>((resolve) => this.once("exit", resolve));
  });
  t.after(release);
  return release;
}

test("only exit restores admission, independently per instance; no default cap", async (t) => {
  const release = holdStops(t);
  const executor = createDefaultExecutor("worker", { maxLiveWorkers: 1 });
  let calls = 0;
  const run = () => executor.execute("async () => await codemode.read({})", { read: async () => ++calls });
  const first = run();
  assert.equal((await run()).error, "Worker capacity exhausted");
  assert.equal((await first).result, 1);
  assert.deepEqual(await run(), { result: undefined, error: "Worker capacity exhausted", logs: [] });
  assert.equal(calls, 1);
  const other = new WorkerExecutor();
  assert.equal((await other.execute("async () => 42", {})).result, 42);
  assert.equal((await other.execute("async () => 43", {})).result, 43);
  await release();
  assert.equal((await run()).result, 2);
});

for (const shape of ["inherited", "non-enumerable", "enumerable"] as const) {
  function options() {
    let reads = 0;
    const descriptor = { get: () => { reads++; return 1; }, enumerable: shape === "enumerable" };
    const target = { prewarm: false };
    if (shape === "inherited") {
      Object.setPrototypeOf(target, Object.defineProperty({}, "maxLiveWorkers", descriptor));
    } else {
      Object.defineProperty(target, "maxLiveWorkers", descriptor);
    }
    return { target, reads: () => reads };
  }

  test(`worker factory reads the limit once and enforces it (${shape})`, async () => {
    const { target, reads } = options();
    const executor = createDefaultExecutor("worker", target);
    let calls = 0;
    const run = () => executor.execute("async () => await codemode.read({})", { read: async () => ++calls });
    const [first, second] = await Promise.all([run(), run()]);
    assert.equal(first.result, 1);
    assert.equal(second.error, "Worker capacity exhausted");
    assert.equal(calls, 1);
    assert.equal(reads(), 1);
  });

  for (const mode of ["pool", "inline"] as const) {
    test(`${mode} factory rejects the worker limit (${shape})`, () => {
      const { target, reads } = options();
      assert.throws(() => createDefaultExecutor(mode, target), /maxLiveWorkers/);
      assert.equal(reads(), 1);
    });
  }
}

test("invalid limits fail at construction and clone failure returns the reservation", async () => {
  const executor = new WorkerExecutor({ maxLiveWorkers: 1 });
  await assert.rejects(executor.execute("async () => 0", [
    // @ts-expect-error Deliberately uncloneable worker data.
    { name: "synthetic", fns: {}, prelude: () => 0 },
  ]), /clone/i);
  assert.equal((await executor.execute("async () => 7", {})).result, 7);
  for (const maxLiveWorkers of [0, -1, 1.5, Infinity, NaN, 2 ** 53]) {
    assert.throws(() => new WorkerExecutor({ maxLiveWorkers }), RangeError);
  }
});

test("a rejected stop warns the host without leaking details or freeing a live slot", async (t) => {
  const release = holdStops(t, true);
  const warnings: unknown[][] = [];
  t.mock.method(process, "emitWarning", (...args: unknown[]) => warnings.push(args));
  const executor = new WorkerExecutor({ maxLiveWorkers: 1 });
  const run = () => executor.execute("async () => 9", {});
  assert.equal((await run()).result, 9);
  assert.deepEqual(warnings, [["WorkerExecutor: worker termination failed", { code: "CODE_DOPE_WORKER_TERMINATION_FAILED" }]]);
  assert.equal((await run()).error, "Worker capacity exhausted");
  await release();
  assert.equal((await run()).result, 9);
});

test("pool and inline reject worker-only admission instead of ignoring it", async () => {
  const options = { maxLiveWorkers: 1, prewarm: false };
  assert.throws(() => new PooledWorkerExecutor(options), /maxLiveWorkers/);
  assert.throws(() => createDefaultExecutor("pool", options), /maxLiveWorkers/);
  assert.throws(() => createDefaultExecutor("inline", options), /maxLiveWorkers/);
  const pool = createDefaultExecutor("pool", { size: 1, prewarm: false });
  try {
    assert.equal((await pool.execute("async () => 11", {})).result, 11);
  } finally {
    await pool.close();
  }
  assert.equal((await createDefaultExecutor("inline").execute("async () => 12", {})).result, 12);
});
