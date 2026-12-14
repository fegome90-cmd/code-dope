import { fileURLToPath } from "node:url";

const [client, isolation = "worker", ...extra] = process.argv.slice(2);
if (extra.length || !["worker", "pool"].includes(isolation) || !["codex", "claude", "opencode"].includes(client)) {
  throw new Error("npm run --silent config -- codex|claude|opencode [worker|pool]");
}
const command = process.execPath;
const args = [fileURLToPath(new URL("./server.mjs", import.meta.url)), isolation];
if (client === "codex") {
  console.log(`[mcp_servers.code-dope]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}`);
} else {
  const config = client === "claude"
    ? { mcpServers: { "code-dope": { type: "stdio", command, args } } }
    : { mcp: { servers: { "code-dope": { type: "local", command: [command, ...args] } } } };
  console.log(JSON.stringify(config, null, 2));
}
