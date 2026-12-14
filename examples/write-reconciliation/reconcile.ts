import type { AuditRecord } from "../../src/index.ts";

/** An audit record is not an external receipt. Never schedule a retry here. */
export function writeDisposition(r: Readonly<AuditRecord> | undefined) {
  if (!r) return "reconcile" as const;
  if (r.decision === "denied") return "not-dispatched" as const;
  if (r.kind !== "write") return "outside-write-scope" as const;
  return r.outcome === "done" && r.ok === true
    ? "reported-success" as const
    : "reconcile" as const;
}
