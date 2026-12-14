/** Exercise the limit directly: the mixed soak retires workers long before maxUses. */
import assert from "node:assert/strict";
import { PooledWorkerExecutor } from "code-dope";

for (const maxUses of [100, 1_000]) {
  const pool = new PooledWorkerExecutor({ size: 1, prewarm: false, idleMs: 0, maxUses, maxQueue: 1 });
  let reads = 0;
  try {
    for (let i = 1; i <= maxUses + 1; i++) {
      const result = await pool.execute(`async () => {
        const clean = typeof globalThis.previous === "undefined";
        globalThis.previous = true;
        return [clean, await codemode.read({})];
      }`, { read: async () => ++reads });
      assert.equal(result.error, undefined);
      assert.deepEqual(result.result, [true, i]);
      assert.equal(pool.stats.spawned, i <= maxUses ? 1 : 2);
      assert.equal(pool.stats.alive, i === maxUses ? 0 : 1);
    }
  } finally {
    await pool.close();
  }
  assert.equal(pool.stats.alive, 0);
  assert.equal(pool.stats.queued, 0);
  console.log(JSON.stringify({ maxUses, reads, workers: pool.stats.spawned, closed: true }));
}
