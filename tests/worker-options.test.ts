import assert from "node:assert/strict";
import { test } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createCodeRunner, type CodeRunnerOptions, type Isolation } from "../src/index.ts";
import { createCodeModeMcpServer, createSearchExecuteMcpServer, type CodeModeMcpOptions, type SearchExecuteOptions } from "../src/mcp.ts";

// Public options remain extensible by existing host interfaces.
interface _Runner extends CodeRunnerOptions { label: string }
interface _Direct extends CodeModeMcpOptions { label: string }
interface _Search extends SearchExecuteOptions { label: string }

// Compile public consumers without connecting servers or starting a pool.
function _checkOptions(upstream: McpServer, isolation: Isolation) {
  const runner = { tools: {}, policy: {} };
  const mcp = { upstream, policy: {} };
  const limited = { maxLiveWorkers: 1, timeoutMs: 500 };
  const pooled = { size: 2, maxQueue: 3, prewarm: false };
  createCodeRunner({ ...runner, executor: { maxLiveWorkers: 1 } });
  createCodeRunner({ ...runner, isolation: "worker", executor: { maxLiveWorkers: 1 } });
  createCodeRunner({ ...runner, isolation, executor: pooled });
  createCodeRunner({ ...runner, isolation: "pool", executor: pooled });
  // @ts-expect-error A shared timeout must not hide the worker-only limit.
  createCodeRunner({ ...runner, isolation: "inline", executor: limited });
  // @ts-expect-error Pools use size, not maxLiveWorkers.
  createCodeRunner({ ...runner, isolation: "pool", executor: limited });

  for (const create of [createCodeModeMcpServer, createSearchExecuteMcpServer]) {
    create({ ...mcp, executorOptions: { maxLiveWorkers: 1 } });
    create({ ...mcp, isolation: "worker", executorOptions: { maxLiveWorkers: 1 } });
    create({ ...mcp, isolation, executorOptions: pooled });
    create({ ...mcp, isolation: "pool", executorOptions: pooled });
  }
  const inline = { ...mcp, isolation: "inline" as const, executorOptions: limited };
  const pool = { ...mcp, isolation: "pool" as const, executorOptions: limited };
  // @ts-expect-error Inline execution has no worker quota.
  createCodeModeMcpServer(inline);
  // @ts-expect-error Pools use size instead.
  createCodeModeMcpServer(pool);
  // @ts-expect-error Inline execution has no worker quota.
  createSearchExecuteMcpServer(inline);
  // @ts-expect-error Pools use size instead.
  createSearchExecuteMcpServer(pool);
}

test("the default runner enforces admission before a second execution starts", async (t) => {
  const runner = createCodeRunner({ tools: {}, policy: {}, executor: { maxLiveWorkers: 1 } });
  t.after(() => runner.close());
  const [first, second] = await Promise.all([runner.run("async () => 42"), runner.run("async () => 43")]);
  assert.equal(first.result, 42);
  assert.equal(second.error, "Worker capacity exhausted");
  assert.deepEqual(second.audit, []);
});

test("both MCP adapters validate worker limits before connecting the upstream", async () => {
  for (const create of [createCodeModeMcpServer, createSearchExecuteMcpServer]) {
    const upstream = new McpServer({ name: "synthetic", version: "1" });
    await assert.rejects(create({ upstream, policy: {}, executorOptions: { maxLiveWorkers: 0 } }), RangeError);
    assert.equal(upstream.server.transport, undefined);
  }
});
