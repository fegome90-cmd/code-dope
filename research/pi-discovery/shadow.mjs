import { searchTools } from "../../src/discovery-core.ts";
import { collisions, policyAllows, validatePolicyPrefixes } from "../../src/policy.ts";

function uniqueNames(rows) {
  const names = rows.map(row => row.name);
  if (names.some(n => typeof n !== "string" || !n.trim())) throw new Error("Invalid name");
  if (new Set(names).size !== names.length) throw new Error("Duplicate name");
  return names;
}

export function shadow(catalog, policy, query, limit, searchCatalog) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) throw new RangeError("Invalid limit");
  if (typeof query !== "string" || !query.trim()) throw new Error("Invalid query");
  const names = uniqueNames(catalog.tools);
  uniqueNames(catalog.namespaces);
  validatePolicyPrefixes(policy, [{ name: "codemode", fns: Object.fromEntries(names.map(n => [n, undefined])) }]);
  const ambiguous = collisions(names);
  const tools = catalog.tools
    .filter(t => policyAllows(policy, "codemode", t.name, ambiguous))
    .map(({ name, description, inputSchema, namespace }) => ({ name, description, inputSchema, namespace }));
  const served = searchTools(tools, query, limit).map(t => t.name);
  const used = new Set(tools.map(t => t.namespace).filter(name => name !== undefined));
  const namespaces = catalog.namespaces
    .filter(ns => used.has(ns.name))
    .map(({ name, description }) => ({ name, description }));
  if (namespaces.length !== used.size) return { served, error: "Invalid namespace" };
  const allowed = new Set(tools.map(t => t.name));
  try {
    const rows = searchCatalog(structuredClone({ tools, namespaces }), query, limit);
    if (!Array.isArray(rows) || rows.length > limit) return { served, error: "Invalid ranking" };
    const candidate = [];
    for (const row of rows) {
      const name = row?.name;
      if (!allowed.delete(name)) return { served, error: "Invalid ranking" };
      candidate.push(name);
    }
    return { served, candidate };
  } catch {
    return { served, error: "Shadow failed" };
  }
}
