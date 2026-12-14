import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = (name) => fileURLToPath(new URL(name, import.meta.url));
const run = (name, ...args) => execFileSync(process.execPath, [script(name), ...args], { encoding: "utf8", timeout: 45000 });
const setup = (dest, npm) => spawnSync(process.execPath, [script("setup-agent.mjs"), dest], {
  env: { ...process.env, npm_execpath: npm }, encoding: "utf8", timeout: 10000,
});

test("installer preserves existing paths and cleans up a failed generator", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "agent install-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const npm = join(dir, "fail.mjs");
  const failure = 'process.stderr.write("generator failed"); process.exitCode = 1;';
  writeFileSync(npm, failure);
  const existing = setup(dir, npm);
  assert.equal(existing.status, 1);
  assert.match(existing.stderr, /ya existe/);
  assert.doesNotMatch(existing.stderr, /generator failed/);
  const nested = setup(script("./agent/invalid-destination"), npm);
  assert.equal(nested.status, 1);
  assert.match(nested.stderr, /fuera del clon/);
  const failed = setup(join(dir, "new agent"), npm);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /generator failed/);
  assert.deepEqual(readdirSync(dir), ["fail.mjs"]);
  assert.equal(readFileSync(npm, "utf8"), failure);
});

test("client snippets point to the local stdio server and default to worker", () => {
  const server = script("./agent/server.mjs");
  const codex = run("./agent/config.mjs", "codex");
  assert.ok(codex.includes("[mcp_servers.code-dope]"));
  assert.ok(codex.includes(`command = ${JSON.stringify(process.execPath)}`));
  assert.ok(codex.includes(`args = ${JSON.stringify([server, "worker"])}`));
  const claude = JSON.parse(run("./agent/config.mjs", "claude"));
  assert.deepEqual(claude.mcpServers["code-dope"], { type: "stdio", command: process.execPath, args: [server, "worker"] });
  const opencode = JSON.parse(run("./agent/config.mjs", "opencode", "pool"));
  assert.deepEqual(opencode.mcp.servers["code-dope"], { type: "local", command: [process.execPath, server, "pool"] });
  for (const args of [["unknown"], ["codex", "inline"]]) {
    const probe = spawnSync(process.execPath, [script("./agent/config.mjs"), ...args], { encoding: "utf8" });
    assert.equal(probe.status, 1);
    assert.equal(probe.stdout, "");
  }
});

test("MCP doctor reads a real pattern and checks an unavailable tool in both modes", () => {
  assert.match(run("./agent/doctor.mjs"), /MCP OK \(worker\)/);
  assert.match(run("./agent/doctor.mjs", "pool"), /MCP OK \(pool\)/);
});
