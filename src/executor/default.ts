import type { Executor } from "../types.ts";
import { QuickJSExecutor } from "./quickjs-executor.ts";
import { WorkerExecutor, type WorkerExecutorOptions } from "./worker-executor.ts";
import { PooledWorkerExecutor, type PooledWorkerExecutorOptions } from "./pool-executor.ts";
import { SANDBOX_HELPERS } from "../helpers.ts";

export type Isolation = "worker" | "pool" | "inline";

/** Only a known worker (including the default) can opt into admission control. */
export type ExecutorSettings<Mode extends Isolation> = PooledWorkerExecutorOptions &
  ([Mode] extends ["worker"] ? WorkerExecutorOptions : { maxLiveWorkers?: never });

/**
 * Default executor with helpers preloaded.
 * "worker" (default): fresh worker thread per execution — host stays responsive, hard kill on timeout. Only this mode accepts maxLiveWorkers.
 * "pool": same isolation, but pre-warmed workers are reused (recycled after any error and after maxUses).
 *         Call `close()` on the returned PooledWorkerExecutor to stop it; idle workers never keep the process alive.
 * "inline": same thread, ~25x lower start-up cost, but a CPU-bound guest blocks the event loop until its deadline.
 */
export function createDefaultExecutor(isolation: "pool", options?: PooledWorkerExecutorOptions): PooledWorkerExecutor;
export function createDefaultExecutor(isolation: "worker" | undefined, options?: PooledWorkerExecutorOptions & WorkerExecutorOptions): Executor;
export function createDefaultExecutor(isolation?: Isolation, options?: PooledWorkerExecutorOptions): Executor;
export function createDefaultExecutor(isolation: Isolation = "worker", options: PooledWorkerExecutorOptions & WorkerExecutorOptions = {}): Executor {
  // Object spread alone would omit inherited or non-enumerable admission limits.
  const { maxLiveWorkers, preludes, ...rest } = options;
  const o = { ...rest, maxLiveWorkers, preludes: [SANDBOX_HELPERS, ...(preludes ?? [])] };
  if (isolation === "inline") {
    if (o.maxLiveWorkers !== undefined) throw new TypeError("Inline execution does not support maxLiveWorkers");
    return new QuickJSExecutor(o);
  }
  if (isolation === "pool") return new PooledWorkerExecutor(o);
  const { size: _s, maxQueue: _q, startupTimeoutMs: _t, maxUses: _m, idleMs: _i, prewarm: _p, ...worker } = o;
  return new WorkerExecutor(worker satisfies WorkerExecutorOptions);
}
