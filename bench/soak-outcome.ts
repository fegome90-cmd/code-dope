/** Only count a deadline reported by the guest executor. A cold-start timeout
 * or a watchdog kill does not show that the workload reached its busy loop. */
export function isGuestTimeout(error: string, timeoutMs: number): boolean {
  const deadline = `Execution timed out after ${timeoutMs}ms`;
  return error === deadline || error === `${deadline} (interrupted)`;
}
