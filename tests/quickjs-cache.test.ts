import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

test("concurrent callers share failed initialization; only new calls start a fresh module", async () => {
  const executor = new URL("../src/executor/quickjs-executor.ts", import.meta.url);
  const real = JSON.stringify(import.meta.resolve("quickjs-emscripten"));
  // Only the executor's import sees the fault. Successful loads use real WASM.
  const fixture = `
    export * from ${real};
    import { newQuickJSWASMModule as create } from ${real};
    export let attempts = 0;
    export function newQuickJSWASMModule(...args) {
      if (++attempts === 1) return Promise.reject(new Error("init-fixture"));
      return create(...args);
    }
  `;
  const url = "data:text/javascript," + encodeURIComponent(fixture);
  const hook = registerHooks({
    resolve(id, context, next) {
      if (id === "quickjs-emscripten" && context.parentURL === executor.href) {
        return { shortCircuit: true, url };
      }
      return next(id, context);
    },
  });
  const { QuickJSExecutor } = await import("../src/executor/quickjs-executor.ts")
    .finally(() => hook.deregister());
  const loader = await import(url);
  let reads = 0;
  const run = () => new QuickJSExecutor().execute("async () => await codemode.read({})", {
    read: async () => {
      reads++;
      return 42;
    },
  });

  const [a, b] = await Promise.allSettled([run(), run()]);
  assert.equal(a.status, "rejected");
  assert.equal(b.status, "rejected");
  assert.match(a.reason.message, /^init-fixture$/);
  assert.equal(b.reason, a.reason);
  assert.equal(loader.attempts, 1);
  assert.equal(reads, 0);

  const results = await Promise.all([run(), run()]);
  assert.deepEqual(results.map(({ result }) => result), [42, 42]);
  assert.equal(loader.attempts, 2);
  assert.equal(reads, 2);
});
