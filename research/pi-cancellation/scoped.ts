import { createCodeRunner, type ToolPolicy } from "../../src/index.ts";

type ScopedTool = (args: unknown, context: { signal: AbortSignal }) => Promise<unknown>;
type Scope = {
  signal: AbortSignal;
  tools: { tools: Record<string, ScopedTool> };
  policy: ToolPolicy;
};

export async function runScoped(code: string, options: Scope) {
  const { policy } = options;
  const ended = new AbortController();
  const signal = AbortSignal.any([options.signal, ended.signal]);
  signal.throwIfAborted();
  // Dispatch has no audit seq. Keep a single outstanding call per synthetic name.
  const pending = new Map<string, AbortController>();
  const tools = Object.fromEntries(Object.entries(options.tools.tools).map(([name, fn]) => [
    name, async (args: unknown) => {
      signal.throwIfAborted();
      if (pending.has(name)) throw new Error("Overlapping calls require distinct lab names");
      const call = new AbortController();
      pending.set(name, call);
      try {
        return await fn(args, { signal: AbortSignal.any([signal, call.signal]) });
      } finally {
        pending.delete(name);
      }
    },
  ]));
  const { approve } = policy;
  const runner = createCodeRunner({
    isolation: "worker",
    tools: { tools },
    policy: {
      ...policy,
      audit(record) {
        // Only policy owns the clock. Abort after its verdict, never race it.
        if (record.outcome === "unknown") pending.get(record.tool)?.abort();
        return policy.audit?.(record);
      },
      approve: approve && (async req => {
        const combined = req.signal ? AbortSignal.any([signal, req.signal]) : signal;
        if (combined.aborted) return false;
        return await approve({ ...req, signal: combined }) === true && !combined.aborted;
      }),
    },
  });
  try {
    return await runner.run(code);
  } finally {
    ended.abort();
    await runner.close();
  }
}
