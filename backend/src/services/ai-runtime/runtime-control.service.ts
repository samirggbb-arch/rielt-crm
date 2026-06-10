import prisma from '../../utils/prisma'
import { isAiRuntimeEnabled, isAiRuntimeWorkerEnabled } from './worker-config'

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN-AI-RUNTIME-CONTROLS-1 — SOFT, application-level AI Runtime switches.
//
// These are a SECOND-layer switch on TOP of the hard env/Coolify gates
// (AI_RUNTIME_ENABLED / AI_RUNTIME_WORKER_ENABLED). The admin panel can only
// NARROW the runtime, never widen it:
//
//   effectiveRuntimeEnabled = hardRuntimeEnabled && softRuntimeEnabled && !emergencyStop
//   effectiveWorkerEnabled  = hardWorkerEnabled  && softWorkerEnabled  && !emergencyStop
//
// Stored as a single row (id = "singleton"). READS never write — a missing row
// degrades to safe defaults (all soft-on, no emergency) so behaviour matches the
// pre-table world until an admin makes the first change. This module makes NO
// provider call, NO charge, and writes NO ledger row. No secret is read/stored.
// ─────────────────────────────────────────────────────────────────────────────

export const RUNTIME_CONTROL_ID = 'singleton'

export interface RuntimeControlState {
  softRuntimeEnabled: boolean
  softWorkerEnabled: boolean
  emergencyStop: boolean
  reason: string | null
  updatedByUserId: string | null
  /** ISO string, or null when the row has never been written. */
  updatedAt: string | null
}

export interface RuntimeControlPatch {
  softRuntimeEnabled?: boolean
  softWorkerEnabled?: boolean
  emergencyStop?: boolean
  reason?: string | null
}

/** Safe defaults when no row exists — identical to the pre-controls behaviour. */
export const DEFAULT_RUNTIME_CONTROL: RuntimeControlState = {
  softRuntimeEnabled: true,
  softWorkerEnabled: true,
  emergencyStop: false,
  reason: null,
  updatedByUserId: null,
  updatedAt: null,
}

interface RuntimeControlRow {
  softRuntimeEnabled: boolean
  softWorkerEnabled: boolean
  emergencyStop: boolean
  reason: string | null
  updatedByUserId: string | null
  updatedAt: Date | null
}

export interface RuntimeControlPrismaLike {
  aiRuntimeControl: {
    findUnique(args: { where: { id: string } }): Promise<RuntimeControlRow | null>
    upsert(args: {
      where: { id: string }
      create: Record<string, unknown>
      update: Record<string, unknown>
    }): Promise<RuntimeControlRow>
  }
}

export interface RuntimeControlDeps {
  prisma: RuntimeControlPrismaLike
  isAiRuntimeEnabled: () => boolean
  isAiRuntimeWorkerEnabled: () => boolean
}

// ── PURE effective-status helpers ──────────────────────────────────────────────

/** Admin soft switch can only NARROW the hard env runtime gate. */
export function computeEffectiveRuntime(
  hardRuntimeEnabled: boolean,
  soft: Pick<RuntimeControlState, 'softRuntimeEnabled' | 'emergencyStop'>,
): boolean {
  return hardRuntimeEnabled && soft.softRuntimeEnabled && !soft.emergencyStop
}

/** Admin soft switch can only NARROW the hard env worker gate. */
export function computeEffectiveWorker(
  hardWorkerEnabled: boolean,
  soft: Pick<RuntimeControlState, 'softWorkerEnabled' | 'emergencyStop'>,
): boolean {
  return hardWorkerEnabled && soft.softWorkerEnabled && !soft.emergencyStop
}

function rowToState(row: RuntimeControlRow | null): RuntimeControlState {
  if (!row) return { ...DEFAULT_RUNTIME_CONTROL }
  return {
    softRuntimeEnabled: row.softRuntimeEnabled,
    softWorkerEnabled: row.softWorkerEnabled,
    emergencyStop: row.emergencyStop,
    reason: row.reason ?? null,
    updatedByUserId: row.updatedByUserId ?? null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  }
}

/** Trim a free-text reason to a safe, bounded string (no secrets expected). */
function sanitizeReason(reason: string | null | undefined): string | null {
  if (reason == null) return null
  const trimmed = String(reason).trim().slice(0, 300)
  return trimmed.length > 0 ? trimmed : null
}

export function createAiRuntimeControl(deps: RuntimeControlDeps) {
  /** READ-ONLY: current soft control state (never writes; missing row → defaults). */
  async function getAiRuntimeControl(): Promise<RuntimeControlState> {
    const row = await deps.prisma.aiRuntimeControl.findUnique({ where: { id: RUNTIME_CONTROL_ID } })
    return rowToState(row)
  }

  /** Apply an admin patch (upsert the singleton row) and return the new state. */
  async function updateAiRuntimeControl(
    patch: RuntimeControlPatch,
    actorUserId: string | null,
  ): Promise<RuntimeControlState> {
    const data: Record<string, unknown> = { updatedByUserId: actorUserId ?? null }
    if (patch.softRuntimeEnabled !== undefined) data.softRuntimeEnabled = patch.softRuntimeEnabled
    if (patch.softWorkerEnabled !== undefined) data.softWorkerEnabled = patch.softWorkerEnabled
    if (patch.emergencyStop !== undefined) data.emergencyStop = patch.emergencyStop
    if (patch.reason !== undefined) data.reason = sanitizeReason(patch.reason)
    const row = await deps.prisma.aiRuntimeControl.upsert({
      where: { id: RUNTIME_CONTROL_ID },
      create: { id: RUNTIME_CONTROL_ID, ...data },
      update: data,
    })
    return rowToState(row)
  }

  /** effectiveRuntime = hard env runtime gate AND soft runtime AND not emergency-stopped. */
  async function isEffectiveRuntimeEnabled(): Promise<boolean> {
    const soft = await getAiRuntimeControl()
    return computeEffectiveRuntime(deps.isAiRuntimeEnabled(), soft)
  }

  /** effectiveWorker = hard env worker gate AND soft worker AND not emergency-stopped. */
  async function isEffectiveWorkerEnabled(): Promise<boolean> {
    const soft = await getAiRuntimeControl()
    return computeEffectiveWorker(deps.isAiRuntimeWorkerEnabled(), soft)
  }

  return { getAiRuntimeControl, updateAiRuntimeControl, isEffectiveRuntimeEnabled, isEffectiveWorkerEnabled }
}

export type AiRuntimeControl = ReturnType<typeof createAiRuntimeControl>

/** Default instance bound to the shared singletons. */
export const aiRuntimeControl = createAiRuntimeControl({
  prisma: prisma as unknown as RuntimeControlPrismaLike,
  isAiRuntimeEnabled,
  isAiRuntimeWorkerEnabled,
})
