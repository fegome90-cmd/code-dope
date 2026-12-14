import { generateTypesFromJsonSchema, jsonSchemaToType } from "./vendor/cf-json-schema-types.js";
import { sanitizeToolName, escapeJsDoc } from "./vendor/cf-utils.js";
import { collisions } from "./policy.js";
const tokens = (s) => s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);
/** A query word matches a tool word exactly, or as a prefix of 3+ chars ("order" ~ "orders"). */
const hit = (words, w) => words.some((x) => x === w || (w.length >= 3 && (x.startsWith(w) || w.startsWith(x)) && x.length >= 3));
/** Rank tools by word overlap with the query (name weighted 3x description). Empty query → no results. */
export function searchTools(catalog, query, limit = 5) {
    const q = [...new Set(tokens(query))];
    if (q.length === 0)
        return [];
    return catalog
        .map((t) => {
        const name = tokens(t.name);
        const desc = tokens(t.description ?? "");
        const score = q.reduce((s, w) => s + (hit(name, w) ? 3 : 0) + (hit(desc, w) ? 1 : 0), 0);
        return { t, score };
    })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.t.name.localeCompare(b.t.name))
        .slice(0, limit)
        .map((x) => x.t);
}
// A TS string index also constrains named fields, unlike additionalProperties.
// Check nested schemas (including local reference targets) without following cycles.
function unsafeOutput(root) {
    const pending = new Set([root]);
    let remaining = 50_000;
    // A map's keys are user-defined names, not schema keywords.
    function scanChildren(node, nameMap) {
        for (const key in node) {
            if (--remaining < 0)
                return true;
            const field = Object.getOwnPropertyDescriptor(node, key);
            if (!field)
                continue;
            // Accessors may return different values on the generator's second read.
            if (field.get)
                return true;
            const child = field.value;
            if (!child || typeof child !== "object")
                continue;
            if (!nameMap && (key === "properties" || key === "definitions" || key === "$defs" || key === "patternProperties")) {
                if (scanChildren(child, true))
                    return true;
            }
            else {
                pending.add(child);
            }
        }
        return false;
    }
    for (const node of pending) {
        const { properties, additionalProperties } = node;
        if (properties && additionalProperties && additionalProperties !== true) {
            for (const key in properties)
                if (Object.hasOwn(properties, key))
                    return true;
        }
        if (scanChildren(node, false))
            return true;
    }
    return false;
}
function outputFor(tool, enabled, preflight = false) {
    if (enabled !== true)
        return undefined;
    try {
        const schema = tool.outputSchema;
        if (!schema || typeof schema !== "object" || Array.isArray(schema))
            return undefined;
        const { properties, required } = schema;
        if (properties !== undefined && (!properties || typeof properties !== "object" || Array.isArray(properties)))
            return undefined;
        if (required !== undefined && !Array.isArray(required))
            return undefined;
        if (unsafeOutput(schema))
            return undefined;
        // The ordinary generator discards both types on a rendering error.
        if (preflight)
            jsonSchemaToType(schema, "Output");
        return schema;
    }
    catch {
        return undefined;
    }
}
/** TypeScript declarations for a subset of tools (Cloudflare generator, vendored). */
export function typesFor(tools, ambiguous = collisions(tools.map((t) => t.name)), structuredOutputs = false) {
    if (tools.some((t) => ambiguous.has(t.name))) {
        // Unique type names and quoted properties keep exact tool names distinct.
        const declarations = [];
        const methods = tools.map((t, i) => {
            const input = `Tool${i}Input`;
            try {
                declarations.push(jsonSchemaToType((t.inputSchema ?? { type: "object" }), input));
            }
            catch {
                declarations.push(`type ${input} = unknown`);
            }
            let output = "unknown";
            const schema = outputFor(t, structuredOutputs);
            if (schema) {
                try {
                    declarations.push(jsonSchemaToType(schema, `Tool${i}Output`));
                    output = `Tool${i}Output`;
                }
                catch {
                    // Keep the input and other methods usable if the output cannot be rendered.
                }
            }
            const name = ambiguous.has(t.name) ? t.name : sanitizeToolName(t.name);
            const doc = t.description ? `\n\t/** ${escapeJsDoc(t.description.replace(/\r?\n/g, " "))} */` : "";
            return `${doc}\n\t${JSON.stringify(name)}: (input: ${input}) => Promise<${output}>;`;
        });
        return `${declarations.join("\n")}\ndeclare const codemode: {${methods.join("")}\n}`;
    }
    return generateTypesFromJsonSchema(Object.fromEntries(tools.map((t) => [t.name, {
            description: t.description,
            inputSchema: (t.inputSchema ?? { type: "object" }),
            outputSchema: outputFor(t, structuredOutputs, true),
        }])));
}
