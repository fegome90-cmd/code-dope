/**
 * WorkerExecutor — runs each execution in a fresh worker thread that hosts a
 * QuickJSExecutor. Adds two properties the inline executor cannot give:
 *  - the host event loop keeps running while guest code burns CPU;
 *  - a hard kill (`worker.terminate()`) on timeout, and any WASM state the guest
 *    corrupted dies with the worker.
 * The worker gets an empty `env` (no inherited secrets) and V8 heap limits.
 * Tool functions (and their credentials) stay in the parent thread; the worker
 * only sends {provider, tool, args} messages and receives results.
 */
import { Worker } from "node:worker_threads";
import type { ExecuteOptions, ExecuteResult, Executor, ResolvedProvider } from "../types.ts";
import type { QuickJSExecutorOptions } from "./quickjs-executor.ts";
import { providerSpecs, runCall, toProviders, type CallMsg, type Fns } from "./worker-bridge.ts";

export interface WorkerExecutorOptions extends QuickJSExecutorOptions {
  /** Positive safe integer per instance, including retiring threads. No queue; unlimited by default. */
  maxLiveWorkers?: number;
  /** V8 old-generation limit for the worker thread, in MB. Default 128. */
  workerHeapMb?: number;
  /** Extra time after timeoutMs before the worker is terminated. Default 1_000. */
  killGraceMs?: number;
}

export const WORKER_ENTRY = new URL(import.meta.url.endsWith(".ts") ? "./worker-entry.ts" : "./worker-entry.js", import.meta.url);

export class WorkerExecutor implements Executor {
  readonly #o: WorkerExecutorOptions;
  readonly #limit: number;
  #live = 0;

  constructor(options: WorkerExecutorOptions = {}) {
    const { maxLiveWorkers } = options;
    if (maxLiveWorkers !== undefined && (!Number.isSafeInteger(maxLiveWorkers) || maxLiveWorkers < 1)) {
      throw new RangeError("WorkerExecutor: maxLiveWorkers must be a positive safe integer");
    }
    this.#limit = maxLiveWorkers ?? Infinity;
    this.#o = options;
  }

  execute(code: string, providersOrFns: ResolvedProvider[] | Fns, options?: ExecuteOptions): Promise<ExecuteResult> {
    if (options?.connectors?.length) {
      return Promise.resolve({ result: undefined, error: "WorkerExecutor does not support connector bindings", logs: [] });
    }
    const providers = toProviders(providersOrFns);
    const { maxLiveWorkers: _limit, workerHeapMb = 128, killGraceMs = 1_000, ...quickjs } = this.#o;
    const timeoutMs = quickjs.timeoutMs ?? 30_000;

    if (this.#live >= this.#limit) {
      return Promise.resolve({ result: undefined, error: "Worker capacity exhausted", logs: [] });
    }
    return new Promise<ExecuteResult>((resolve) => {
      let settled = false;
      this.#live++;
      let worker: Worker;
      try {
        worker = new Worker(WORKER_ENTRY, {
          workerData: { mode: "once", code, providers: providerSpecs(providers), options: { ...quickjs, timeoutMs } },
          env: {},
          stderr: true, // capture emscripten abort noise instead of inheriting it
          resourceLimits: { maxOldGenerationSizeMb: workerHeapMb },
        });
      } catch (error) {
        this.#live--;
        throw error;
      }
      worker.stderr.resume();
      const finish = (r: ExecuteResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(kill);
        void worker.terminate().catch(() => {
          // Never expose the rejection payload or release a thread before exit.
          process.emitWarning("WorkerExecutor: worker termination failed", { code: "CODE_DOPE_WORKER_TERMINATION_FAILED" });
        });
        resolve(r);
      };
      const kill = setTimeout(
        () => finish({ result: undefined, error: `Execution timed out after ${timeoutMs}ms (worker terminated)`, logs: [] }),
        timeoutMs + killGraceMs,
      );
      const byName = new Map(providers.map((p) => [p.name, p.fns as Fns]));

      worker.on("message", async (m: CallMsg | { type: "done"; result: ExecuteResult }) => {
        if (m.type === "done") return finish(m.result);
        const reply = await runCall(byName, m);
        if (!settled) worker.postMessage(reply);
      });
      worker.on("error", (e) => finish({ result: undefined, error: `Sandbox worker failed: ${e.message}`, logs: [] }));
      worker.once("exit", (c) => {
        this.#live--;
        finish({ result: undefined, error: `Sandbox worker exited (code ${c})`, logs: [] });
      });
    });
  }
}
