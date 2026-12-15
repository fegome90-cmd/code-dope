import type { Executor } from "../types.ts";
import { type WorkerExecutorOptions } from "./worker-executor.ts";
import { PooledWorkerExecutor, type PooledWorkerExecutorOptions } from "./pool-executor.ts";
export type Isolation = "worker" | "pool" | "inline";
/** Only a known worker (including the default) can opt into admission control. */
export type ExecutorSettings<Mode extends Isolation> = PooledWorkerExecutorOptions & ([Mode] extends ["worker"] ? WorkerExecutorOptions : {
    maxLiveWorkers?: never;
});
/**
 * Default executor with helpers preloaded.
 * "worker" (default): fresh worker thread per execution — host stays responsive, hard kill on timeout. Only this mode accepts maxLiveWorkers.
 * "pool": same isolation, but pre-warmed workers are reused (recycled after any error and after maxUses).
 *         Call `close()` on the returned PooledWorkerExecutor to stop it; idle workers never keep the process alive.
 * "inline": same thread, ~25x lower start-up cost, but a CPU-bound guest blocks the event loop until its deadline.
 */
export declare function createDefaultExecutor(isolation: "pool", options?: PooledWorkerExecutorOptions): PooledWorkerExecutor;
export declare function createDefaultExecutor(isolation: "worker" | undefined, options?: PooledWorkerExecutorOptions & WorkerExecutorOptions): Executor;
export declare function createDefaultExecutor(isolation?: Isolation, options?: PooledWorkerExecutorOptions): Executor;
