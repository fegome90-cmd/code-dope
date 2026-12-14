import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [mode = "worker", ...extra] = process.argv.slice(2);
if (extra.length || !["worker", "pool"].includes(mode)) throw new Error("Expected worker or pool");
const client = new Client({ name: "code-dope-doctor", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("./server.mjs", import.meta.url)), mode],
  stderr: "inherit",
});
try {
  await client.connect(transport);
  assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["code"]);
  const call = (code) => client.callTool({ name: "code", arguments: { code } }, undefined, { timeout: 15000 });
  const overBudget = await call("async () => { for (let i = 0; i < 5; i++) await codemode.patterns({}); }");
  assert.equal(overBudget.isError, true);
  assert.match(overBudget.content[0].text, /call budget of 4 exhausted/);
  const result = await call('async () => (await codemode.patterns({})).filter(p => p.id === "mcp-code-tool").map(p => p.id)');
  assert.ok(!result.isError, result.content[0].text);
  assert.deepEqual(JSON.parse(result.content[0].text), ["mcp-code-tool"]);
  const missing = await call("async () => codemode.unavailable({})");
  assert.equal(missing.isError, true);
} finally {
  await client.close();
}
console.log(`MCP OK (${mode}). Catálogo disponible y herramienta inexistente rechazada.`);
