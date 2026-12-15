import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createCodeModeMcpServer } from "../src/mcp.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import ts from "typescript";
import { typesFor, type ToolEntry } from "../src/index.ts";

const zone = { type: "object", properties: { zone: { type: "string" } }, required: ["zone"] };

function compile(t: TestContext, declarations: string, usage: string) {
  const dir = mkdtempSync(join(tmpdir(), "discovery-output-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "consumer.mts");
  writeFileSync(file, declarations + "\nexport {};\n" + usage);
  const program = ts.createProgram([file], {
    strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
    types: [], skipLibCheck: true,
  });
  const errors = ts.getPreEmitDiagnostics(program);
  assert.equal(errors.length, 0, ts.formatDiagnostics(errors, ts.createCompilerHost({})));
}

test("only an explicit opt-in declares guaranteed final results", (t) => {
  const tools: ToolEntry[] = [{ name: "lookup", outputSchema: zone }, { name: "mixed" }];
  const baseline = typesFor([{ name: "lookup" }, { name: "mixed" }]);
  assert.match(baseline, /type LookupOutput = unknown/);
  assert.equal(typesFor(tools), baseline);
  assert.equal(typesFor(tools, undefined, false), baseline);
  compile(t, typesFor(tools, undefined, true), `
    const value = await codemode.lookup({});
    const ok: string = value.zone;
    // @ts-expect-error A zone is not numeric.
    const wrong: number = value.zone;
    // @ts-expect-error No guarantee for the final mixed response.
    (await codemode.mixed({})).zone;
  `);
});

test("colliding methods keep distinct outputs and exact names after filtering", (t) => {
  const tools: ToolEntry[] = [{ name: "get-id", outputSchema: zone }, { name: "get_id" }];
  const baseline = typesFor([{ name: "get-id" }, { name: "get_id" }]);
  assert.match(baseline, /"get-id".*Promise<unknown>/);
  assert.equal(typesFor(tools), baseline);
  compile(t, typesFor(tools, undefined, true), `
    const value = await codemode["get-id"]({});
    const ok: string = value.zone;
    // @ts-expect-error The first method returns a string field.
    const wrong: number = value.zone;
    // @ts-expect-error The second method has no output schema.
    (await codemode.get_id({})).zone;
  `);
  const visible = typesFor([tools[0]], new Set(["get-id", "get_id"]), true);
  assert.match(visible, /"get-id".*Promise<Tool0Output>/);
  assert.match(visible, /zone: string/);
  assert.doesNotMatch(visible, /get_id/);
});

for (const [name, sibling] of [["lookup", "other"], ["get-id", "get_id"]]) {
  const inputSchema = { type: "object", properties: { id: { type: "string" } }, required: ["id"] };
  const mixed = { ...zone, additionalProperties: { type: "number" } };
  for (const keyword of ["items", "prefixItems"]) {
    test(`${name}: ${keyword} outputs require a guaranteed tuple length`, (t) => {
      const tuple = { type: "array", [keyword]: [{ type: "string" }] };
      const closed = keyword === "items" ? { additionalItems: false } : { items: false };
      const tools = [
        { name, inputSchema, outputSchema: tuple },
        { name: sibling, outputSchema: { type: "array", items: { type: "string" }, examples: [tuple] } },
        { name: "longer", outputSchema: { ...tuple, minItems: 1 } },
        { name: "shorter", outputSchema: { ...tuple, ...closed } },
        { name: "nested", outputSchema: { type: "object", properties: { list: tuple }, required: ["list"] } },
        { name: "linked", outputSchema: { $ref: "#/$defs/list", $defs: { list: tuple } } },
        { name: "exact", outputSchema: { ...tuple, minItems: 1, maxItems: 1 } },
        { name: "bounded", outputSchema: { ...tuple, minItems: 1, ...closed } },
        { name: "scalar", outputSchema: { ...tuple, type: "string" } },
        { name: "hiddenItems", outputSchema: Object.defineProperty({ type: "array" }, "items", { value: { type: "string" } }) },
      ];
      assert.equal(typesFor(tools), typesFor(tools.map(({ name, inputSchema }) => ({ name, inputSchema }))));
      compile(t, typesFor(tools, undefined, true), `
        // @ts-expect-error The first element may be missing.
        const first: string = (await codemode["${name}"]({ id: "a" }))[0];
        // @ts-expect-error Falling back on the output must not erase the input.
        await codemode["${name}"]({ id: 1 });
        // @ts-expect-error The array may have extra positions.
        const long: [string] = await codemode.longer({});
        // @ts-expect-error Closing the tail does not require the first element.
        const short: [string] = await codemode.shorter({});
        // @ts-expect-error Nested positions are not guaranteed either.
        const nested: string = (await codemode.nested({})).list[0];
        // @ts-expect-error A reference cannot guarantee the tuple length.
        const linked: [string] = await codemode.linked({});
        const array: string[] = await codemode["${sibling}"]({});
        const exact: [string] = await codemode.exact({});
        const bounded: [string] = await codemode.bounded({});
        const scalar: string = await codemode.scalar({});
        const homogeneous: string[] = await codemode.hiddenItems({});
      `);
    });
  }

  test(`${name}: never read a changing $ref while declaring outputs`, (t) => {
    let reads = 0;
    const refs = { $defs: { safe: zone, mixed } };
    const changing = {
      ...refs,
      get $ref() { return ++reads === 1 ? "#/$defs/safe" : "#/$defs/mixed"; },
    };
    const tools = [
      { name, inputSchema, outputSchema: changing },
      { name: sibling, outputSchema: { ...refs, $ref: "#/$defs/safe" } },
      { name: "inherited", outputSchema: Object.create(changing) },
    ];
    const declarations = typesFor(tools, undefined, true);
    assert.equal(reads, 0);
    compile(t, declarations, `
      const result = await codemode["${name}"]({ id: "a" });
      // @ts-expect-error An accessor is not a stable output contract.
      result.zone;
      // @ts-expect-error An inherited reference must not reach the renderer either.
      (await codemode.inherited({})).zone;
      // @ts-expect-error A failed output must preserve the input restriction.
      await codemode["${name}"]({ id: 1 });
      const text: string = (await codemode["${sibling}"]({})).zone;
    `);
  });

  test(`${name}: annotation data is not a schema unless referenced`, (t) => {
    const dictionary = {
      type: "object", additionalProperties: { type: "number" },
      examples: [{ properties: { x: 1 }, additionalProperties: 42 }],
    };
    const annotated = { ...zone, examples: [mixed], default: mixed, $defs: { unused: mixed } };
    const tools = [
      { name, outputSchema: dictionary },
      { name: sibling, outputSchema: annotated },
      { name: "linked", outputSchema: { $ref: "#/examples/0", examples: [mixed] } },
    ];
    compile(t, typesFor(tools, undefined, true), `
      const count: number = (await codemode["${name}"]({})).north;
      const text: string = (await codemode["${sibling}"]({})).zone;
      // @ts-expect-error The referenced object actually has a conflicting index.
      (await codemode.linked({})).zone;
    `);
  });

  test(`${name}: mixed index signatures fall back even inside arrays`, (t) => {
    const tools = [
      { name, inputSchema, outputSchema: mixed },
      { name: sibling, outputSchema: zone },
      { name: "nested", outputSchema: { type: "array", items: mixed } },
      { name: "counts", outputSchema: { type: "object", additionalProperties: { type: "number" } } },
      { name: "keys", outputSchema: {
        type: "object",
        properties: { properties: { type: "string" }, additionalProperties: { type: "number" } },
        required: ["properties", "additionalProperties"],
      } },
      { name: "wrapped", outputSchema: { type: "object", properties: { properties: mixed } } },
    ];
    compile(t, typesFor(tools, undefined, true), `
      const result = await codemode["${name}"]({ id: "a" });
      // @ts-expect-error The index signature would contradict zone.
      result.zone;
      // @ts-expect-error The nested result is also unknown.
      (await codemode.nested({}))[0];
      const count: number = (await codemode.counts({})).north;
      const keys = await codemode.keys({});
      const text: string = keys.properties;
      const n: number = keys.additionalProperties;
      // @ts-expect-error A field named properties can itself contain an unsafe schema.
      (await codemode.wrapped({})).properties;
      const ok: string = (await codemode["${sibling}"]({})).zone;
    `);
  });

  test(`${name}: throwing output access preserves inputs and siblings`, (t) => {
    const tools = [
      { name, inputSchema, outputSchema: { get type() { throw Error("unavailable"); } } },
      { name: sibling, outputSchema: zone },
    ];
    assert.equal(typesFor(tools), typesFor([{ name, inputSchema }, { name: sibling }]));
    compile(t, typesFor(tools, undefined, true), `
      const result = await codemode["${name}"]({ id: "a" });
      // @ts-expect-error Output failure must not erase the input type.
      await codemode["${name}"]({ id: 1 });
      // @ts-expect-error Unavailable outputs are unknown.
      result.zone;
      const ok: string = (await codemode["${sibling}"]({})).zone;
    `);
    const broken = { name, inputSchema, get outputSchema() { throw Error("unavailable"); } };
    assert.equal(typesFor([broken, tools[1]], undefined, true), typesFor([{ name, inputSchema }, tools[1]], undefined, true));
  });
}

test("malformed schemas stay unknown without losing bounded recursive siblings", () => {
  const recursive = {
    type: "object",
    properties: { zone: { type: "string" }, next: { $ref: "#/definitions/node" } },
    required: ["zone"],
  };
  const tools = [
    { name: "broken", outputSchema: { type: "object", properties: "bad" } },
    { name: "absent" },
    { name: "tree", outputSchema: { definitions: { node: recursive }, $ref: "#/definitions/node" } },
  ];
  const ordinary = typesFor(tools, undefined, true);
  assert.match(ordinary, /type BrokenOutput = unknown/);
  assert.match(ordinary, /type AbsentOutput = unknown/);
  assert.match(ordinary, /type TreeOutput = \{[^}]*zone: string[^}]*next\?: unknown/);
  const quoted = typesFor(tools, new Set(["broken"]), true);
  assert.match(quoted, /"broken".*Promise<unknown>/);
  assert.match(quoted, /"absent".*Promise<unknown>/);
  assert.match(quoted, /type Tool2Output = \{[^}]*zone: string[^}]*next\?: unknown/);
});

test("MCP does not promise structured content when the final compatibility result differs", async (t) => {
  const upstream = new McpServer({ name: "synthetic", version: "1" });
  upstream.registerTool("lookup", { inputSchema: {}, outputSchema: { zone: z.string() } }, async () => ({
    content: [], structuredContent: { zone: "north" }, toolResult: { zone: 42 },
  }));
  const server = await createCodeModeMcpServer({ upstream, policy: { read: ["lookup"] } });
  const client = new Client({ name: "consumer", version: "1" });
  t.after(async () => { await Promise.all([client.close(), server.close(), upstream.close()]); });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  const { tools } = await client.listTools();
  assert.match(tools.find((tool) => tool.name === "code")?.description ?? "", /type LookupOutput = unknown/);
  const result = await client.callTool({
    name: "code", arguments: { code: "async () => codemode.lookup({})" },
  });
  assert.notEqual(result.isError, true);
  assert.deepEqual(JSON.parse((result.content as { text: string }[])[0].text), { zone: 42 });
});
