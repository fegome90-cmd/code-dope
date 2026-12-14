import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createCodeModeMcpServer } from "code-dope/mcp";

const [isolation = "worker", ...extra] = process.argv.slice(2);
if (extra.length || !["worker", "pool"].includes(isolation)) throw new Error("Expected worker or pool");

const catalog = new URL("../catalog/patterns.json", import.meta.resolve("code-dope"));
const { patterns } = JSON.parse(readFileSync(catalog, "utf8"));
const upstream = new McpServer({ name: "code-dope-catalog", version: "1.0.0" });
upstream.registerTool("patterns", {
  description: "List Code Dope patterns, tasks and source references. Read only.",
  inputSchema: {},
}, async () => ({
  content: [{ type: "text", text: JSON.stringify(patterns.map(({ id, tasks, source }) => ({ id, tasks, source }))) }],
}));

const server = await createCodeModeMcpServer({
  upstream, isolation,
  policy: { read: ["patterns"], maxCalls: 4 },
  executorOptions: { timeoutMs: 5000, size: 2, maxQueue: 8, maxUses: 100, startupTimeoutMs: 5000 },
});
await server.connect(new StdioServerTransport());
