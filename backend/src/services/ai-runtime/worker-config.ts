// AI Runtime worker config — env gating (AI-RUNTIME-WORKER-SKELETON-1 / BL-198c)
//
// The worker is INERT BY DEFAULT. It only polls/claims when BOTH master and
// worker switches are explicitly true:
//   AI_RUNTIME_ENABLED=true  AND  AI_RUNTIME_WORKER_ENABLED=true
// Everything here is a pure env read (no I/O, no secrets) — unit-testable by
// mutating process.env. No secret values are ever read or logged.

function truthy(value: string | undefined): boolean {
  if (!value) return false
  const s = value.trim().toLowerCase()
  return s === 'true' || s === '1' || s === 'yes' || s === 'on'
}

function clampInt(value: string | undefined, def: number, min: number, max: number): number {
  const n = value != null ? Number.parseInt(value, 10) : NaN
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(min, n))
}

/** Master AI Runtime switch. Default false. Governs the whole AI Runtime phase. */
export function isAiRuntimeEnabled(): boolean {
  return truthy(process.env.AI_RUNTIME_ENABLED)
}

/** Worker switch. Requires the master switch AND the worker switch. Default false. */
export function isAiRuntimeWorkerEnabled(): boolean {
  return isAiRuntimeEnabled() && truthy(process.env.AI_RUNTIME_WORKER_ENABLED)
}

/** Poll interval (ms). Default 2000; clamped to [250, 60000] to avoid hot loops. */
export function getWorkerPollMs(): number {
  return clampInt(process.env.AI_RUNTIME_WORKER_POLL_MS, 2_000, 250, 60_000)
}

/** Lease duration (ms) a claimed job is held for. Default 60000; clamped. */
export function getWorkerLeaseMs(): number {
  return clampInt(process.env.AI_RUNTIME_WORKER_LEASE_MS, 60_000, 5_000, 600_000)
}

/** Opaque worker identity for lockedBy. Default host:pid (no secrets). */
export function getWorkerId(): string {
  const explicit = process.env.AI_RUNTIME_WORKER_ID?.trim()
  if (explicit) return explicit
  return `${process.env.HOSTNAME || 'host'}:${process.pid}`
}

/**
 * Max concurrent jobs. Default 1; clamped to [1, 8]. The BL-198c skeleton runs
 * sequentially (single in-flight guard); concurrency > 1 is a later worker
 * optimisation and is parsed here only for config completeness.
 */
export function getMaxConcurrency(): number {
  return clampInt(process.env.AI_RUNTIME_MAX_CONCURRENCY, 1, 1, 8)
}
