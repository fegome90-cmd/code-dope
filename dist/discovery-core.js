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
// The renderer emits fixed TS tuples, but positional schemas alone permit
// missing and extra elements. Only trust bounds declared as data properties.
function unsafeTuple(node, pending) {
    const type = Object.getOwnPropertyDescriptor(node, "type")?.value;
    if (typeof type === "string" && type !== "array")
        return false;
    for (const key of ["prefixItems", "items"]) {
        if (!(key in node))
            continue;
        const field = Object.getOwnPropertyDescriptor(node, key);
        if (!field || !("value" in field))
            return true;
        const value = field.value;
        if (!Array.isArray(value)) {
            // The renderer reads items even when the generic traversal cannot enumerate it.
            if (key === "items" && !field.enumerable && value && typeof value === "object")
                pending.add(value);
            continue;
        }
        const length = value.length;
        if (!field.enumerable)
            return true;
        const tail = key === "prefixItems" ? "items" : "additionalItems";
        const min = Object.getOwnPropertyDescriptor(node, "minItems")?.value;
        const max = Object.getOwnPropertyDescriptor(node, "maxItems")?.value;
        const closed = Object.getOwnPropertyDescriptor(node, tail)?.value === false;
        return min !== length || (max !== length && !closed);
    }
    return false;
}
// Check nested schemas (including local reference targets) without following cycles.
function unsafeOutput(root) {
    const pending = new Set([root]);
    // Follow only schema edges used by the renderer, never arbitrary annotation data.
    const edges = new Set(["properties", "additionalProperties", "items", "prefixItems", "anyOf", "oneOf", "allOf"]);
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
            if (!nameMap && !edges.has(key))
                continue;
            const child = field.value;
            if (!child || typeof child !== "object")
                continue;
            if (!nameMap && (key === "properties" || Array.isArray(child))) {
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
        // A local pointer can make an otherwise unused value a schema.
        // The renderer reads $ref again. Only trust an own data property.
        const descriptor = Object.getOwnPropertyDescriptor(node, "$ref");
        if (descriptor ? !("value" in descriptor) : "$ref" in node)
            return true;
        const ref = descriptor?.value;
        if (typeof ref === "string" && ref) {
            if (!ref.startsWith("#/"))
                continue;
            remaining -= ref.length;
            if (remaining < 0)
                return true;
            let target = root;
            for (const part of ref.slice(2).split("/")) {
                const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
                if (!target || typeof target !== "object")
                    break;
                const field = Object.getOwnPropertyDescriptor(target, key);
                if (field?.get)
                    return true;
                target = field?.value;
            }
            if (target && typeof target === "object" && !Array.isArray(target))
                pending.add(target);
            continue;
        }
        if (unsafeTuple(node, pending))
            return true;
        // A TS string index also constrains named fields, unlike additionalProperties.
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
