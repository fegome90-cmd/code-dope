import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { searchTools } from "../../src/discovery-core.ts";
import { shadow } from "./shadow.mjs";

// Resolve the import condition from the approved workspace, not this repository.
const root = process.env.PI_ROOT;
assert.ok(root && isAbsolute(root), "Set PI_ROOT to the absolute path of the built Pi checkout");
const pkg = realpathSync(join(root, "node_modules/@earendil-works/pi-codemode"));
assert.ok(pkg.startsWith(realpathSync(root) + sep));
const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
assert.equal(manifest.name, "@earendil-works/pi-codemode");
assert.equal(manifest.version, "1.10.0");
const url = execFileSync(process.execPath, [
  "--input-type=module", "-e",
  'console.log(import.meta.resolve("@earendil-works/pi-codemode/discovery"))',
], { cwd: root, encoding: "utf8" }).trim();
assert.ok(realpathSync(fileURLToPath(url)).startsWith(pkg + sep));
const { searchCatalog } = await import(url);

const full = {
  tools: [
    { name: "window", description: "Desktop view" },
    { name: "capture", description: "Screenshot of current window" },
    { name: "lookup", description: "Find parcel",
      inputSchema: { type: "object", properties: { postalCode: { type: "string" } } } },
    { name: "read_invoice", description: "Read invoice" },
    { name: "get_record", description: "Fetch document", namespace: "shipping" },
    { name: "traffic", description: "Tránsito público" },
    { name: "secretxyz", description: "never expose", namespace: "private" },
    { name: "internal_not_listed", description: "unclassified" },
  ],
  namespaces: [
    { name: "shipping", description: "maritime freight" },
    { name: "private", instructions: "restricted words" },
  ],
};
const visible = ["window", "capture", "lookup", "read_invoice", "get_record", "traffic"];
const policy = { read: [...visible, "secretxyz"], deny: ["secretxyz"] };

test("only visible metadata reaches public Pi discovery; local order is served", () => {
  let received;
  const result = shadow(full, policy, "screenshot window", 3, (copy, query, limit) => {
    received = copy;
    return searchCatalog(copy, query, limit);
  });
  assert.deepEqual(received.tools.map(t => t.name), visible);
  assert.deepEqual(received.namespaces, [full.namespaces[0]]);
  assert.doesNotMatch(JSON.stringify(received), /secretxyz|internal_not_listed|restricted words|private/);
  assert.deepEqual(result.served, ["window", "capture"]);
  assert.equal(result.candidate[0], "capture");
});

test("reject invalid inputs before invoking the candidate", () => {
  let calls = 0;
  const probe = (catalog = full, rules = policy, k = 3, query = "window") =>
    shadow(catalog, rules, query, k, () => { calls++; return []; });
  for (const k of [0, 1.5, 21]) assert.throws(() => probe(full, policy, k), /limit/);
  assert.throws(() => probe(full, policy, 3, "  "), /query/);
  assert.throws(() => probe({ ...full, tools: [...full.tools, full.tools[7]] }), /Duplicate/);
  assert.throws(() => probe({ ...full, namespaces: [...full.namespaces, full.namespaces[0]] }), /Duplicate/);
  assert.throws(() => probe({ ...full, tools: [{ name: "" }] }), /name/);
  assert.throws(() => probe({ ...full, tools: [{ name: "other.view" }] },
    { deny: ["other.view"] }), /unknown provider prefix/);
  assert.equal(calls, 0);
});

test("a stale or malformed ranking cannot replace the answer after revocation", () => {
  const revoked = { ...policy, deny: ["secretxyz", "capture", "get_record"] };
  for (const names of [["capture"], ["window", "window"], ["window", "traffic"], [null]]) {
    let received;
    const limit = names[1] === "traffic" ? 1 : 3;
    const result = shadow(full, revoked, "window", limit, copy => {
      received = copy;
      return names.map(name => ({ name }));
    });
    assert.deepEqual(received.namespaces, []);
    assert.ok(!received.tools.some(t => t.name === "capture"));
    assert.deepEqual(result, { served: ["window"], error: "Invalid ranking" });
  }
});

test("candidate mutations and exceptions cannot affect the host or leak errors", () => {
  const saved = structuredClone(full);
  const result = shadow(full, policy, "screenshot window", 3, copy => {
    copy.tools[2].inputSchema.properties.postalCode.type = "number";
    copy.namespaces[0].description = "changed";
    copy.tools.length = 0;
    throw new Error("private details");
  });
  assert.deepEqual(result, { served: ["window", "capture"], error: "Shadow failed" });
  assert.deepEqual(full, saved);
});

test("colliding aliases require an exact allow rule before filtering", () => {
  const catalog = {
    tools: [{ name: "get-id", namespace: "private" }, { name: "get_id" }],
    namespaces: full.namespaces,
  };
  const result = shadow(catalog, { read: ["get_id"] }, "get_id", 3, (copy, q, k) => {
    assert.deepEqual(copy.tools.map(t => t.name), ["get_id"]);
    assert.deepEqual(copy.namespaces, []);
    return searchCatalog(copy, q, k);
  });
  assert.deepEqual(result, { served: ["get_id"], candidate: ["get_id"] });
});

function checkTop(names, expected) {
  if (expected === null) return assert.deepEqual(names, []);
  assert.ok(names.length, "unexpected empty");
  assert.equal(names[0], expected);
}

for (const [query, local, pi] of [
  ["screenshot window", "window", "capture"],
  ["postalCode", null, "lookup"],
  ["read_invoice", "read_invoice", "read_invoice"],
  ["maritime", null, "get_record"],
  ["tránsito", "traffic", "traffic"],
  ["missingzzz", null, null],
  ["secretxyz", null, null],
]) {
  test(`public ranking: ${query}`, () => {
    const result = shadow(full, policy, query, 3, searchCatalog);
    assert.equal(result.error, undefined);
    const baseline = searchTools(full.tools.filter(t => visible.includes(t.name)), query, 3);
    assert.deepEqual(result.served, baseline.map(t => t.name));
    checkTop(result.served, local);
    checkTop(result.candidate, pi);
  });
}

test("the oracle rejects a false empty and the wrong first result", () => {
  const empty = shadow(full, policy, "postalCode", 3, () => []);
  assert.deepEqual(empty.served, []);
  assert.throws(() => checkTop(empty.candidate, "lookup"), /unexpected empty/);
  assert.throws(() => checkTop(["window"], "capture"), assert.AssertionError);
});

test("stale namespace references stop the shadow, not the local search", () => {
  let called = false;
  const result = shadow({ ...full, namespaces: [] }, policy, "get_record", 3, () => {
    called = true;
    return [];
  });
  assert.equal(called, false);
  assert.deepEqual(result, { served: ["get_record"], error: "Invalid namespace" });
});
