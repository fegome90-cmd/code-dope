import assert from "node:assert/strict";
import { test } from "node:test";
import { QuickJSContext, QuickJSRuntime } from "quickjs-emscripten";
import { QuickJSExecutor } from "../src/executor/quickjs-executor.ts";

test("a slow fresh QuickJS context cannot exhaust the guest deadline before evaluation", async (t) => {
  const original = QuickJSRuntime.prototype.newContext;
  const context = t.mock.method(QuickJSRuntime.prototype, "newContext", function (this: QuickJSRuntime, ...args: Parameters<typeof original>) {
    const vm = original.apply(this, args);
    // Simulate a descheduled worker during context creation, before any code runs.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 350);
    return vm;
  });
  const executor = new QuickJSExecutor({ timeoutMs: 200 });
  const result = await executor.execute("async () => 42", {});
  assert.equal(context.mock.callCount(), 1);
  assert.equal(result.error, undefined);
  assert.equal(result.result, 42);
});

test("a delayed internal bridge install does not consume the caller budget", async (t) => {
  const original = QuickJSContext.prototype.evalCode;
  let first = true;
  t.mock.method(QuickJSContext.prototype, "evalCode", function (this: QuickJSContext, ...args: Parameters<typeof original>) {
    if (first) {
      first = false;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 350);
    }
    return original.apply(this, args);
  });
  const executor = new QuickJSExecutor({ timeoutMs: 200, preludes: ["globalThis.n = 41"] });
  const result = await executor.execute("async () => n + 1", {});
  assert.equal(first, false);
  assert.equal(result.error, undefined);
  assert.equal(result.result, 42);
});

test("a caller-supplied prelude still runs inside the guest deadline", { timeout: 5000 }, async () => {
  const executor = new QuickJSExecutor({ timeoutMs: 150, preludes: ["while (true) {}"] });
  const result = await executor.execute("async () => 42", {});
  assert.match(result.error ?? "", /Prelude failed: interrupted/);
  assert.equal(result.result, undefined);
});
