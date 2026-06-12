import { Prisma } from '@prisma/client'
import prisma from '../utils/prisma'

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — DB-backed single-active-runtime lease per bot/env.
// A runtime must ACQUIRE the lease before polling, RENEW it periodically, and RELEASE
// it on shutdown. Race-safe: first-acquire uses the unique leaseKey constraint; steal/
// renew/release use conditional updateMany (Postgres re-checks the WHERE under the row
// lock, so two runtimes can never both hold an unexpired lease). NO tokens/secrets
// stored (leaseKey = env+botUsername; metadata safe-only). NO provider/AI/ledger.

const TTL_MIN = 30
const TTL_MAX = 300

function clampTtl(ttlSeconds: unknown): number {
  const n = Number(ttlSeconds)
  if (!Number.isFinite(n)) return 90
  return Math.min(TTL_MAX, Math.max(TTL_MIN, Math.round(n)))
}

/** Truncate the holder id for safe display (it's a random id, not a secret — still trimmed). */
function safeHolder(id: string | null | undefined): string | null {
  if (!id) return null
  return id.length <= 10 ? id : `${id.slice(0, 8)}…`
}

type AcquireInput = {
  leaseKey: string
  environment: string
  holderId: string
  botUsername?: string | null
  botId?: string | null
  holderHostname?: string | null
  holderPid?: string | null
  holderStartedAt?: string | null
  ttlSeconds?: number
}

export async function acquireLease(input: AcquireInput) {
  const ttl = clampTtl(input.ttlSeconds)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + ttl * 1000)
  const holderStartedAt = input.holderStartedAt ? new Date(input.holderStartedAt) : null
  const holderData = {
    environment: input.environment,
    botUsername: input.botUsername ?? null,
    botId: input.botId ?? null,
    holderId: input.holderId,
    holderHostname: input.holderHostname ?? null,
    holderPid: input.holderPid ?? null,
    holderStartedAt: Number.isNaN(holderStartedAt?.getTime()) ? null : holderStartedAt,
  }

  let existing = await prisma.telegramRuntimeLease.findUnique({ where: { leaseKey: input.leaseKey } })

  // First acquire — rely on the unique leaseKey to settle a create race.
  if (!existing) {
    try {
      const created = await prisma.telegramRuntimeLease.create({
        data: { leaseKey: input.leaseKey, ...holderData, status: 'active', acquiredAt: now, renewedAt: now, expiresAt },
      })
      return { acquired: true, leaseKey: created.leaseKey, holderId: created.holderId, expiresAt: created.expiresAt.toISOString() }
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
      existing = await prisma.telegramRuntimeLease.findUnique({ where: { leaseKey: input.leaseKey } }) // lost the create race
    }
  }

  if (existing) {
    // Same holder → reacquire (idempotent renew).
    if (existing.holderId === input.holderId) {
      await prisma.telegramRuntimeLease.update({
        where: { leaseKey: input.leaseKey },
        data: { ...holderData, status: 'active', renewedAt: now, expiresAt },
      })
      return { acquired: true, leaseKey: input.leaseKey, holderId: input.holderId, expiresAt: expiresAt.toISOString() }
    }
    // Different holder → steal ONLY if expired or released (race-safe conditional update).
    const steal = await prisma.telegramRuntimeLease.updateMany({
      where: {
        leaseKey: input.leaseKey,
        holderId: { not: input.holderId },
        OR: [{ expiresAt: { lt: now } }, { status: { in: ['released', 'expired'] } }],
      },
      data: { ...holderData, status: 'active', acquiredAt: now, renewedAt: now, expiresAt },
    })
    if (steal.count === 1) {
      return { acquired: true, leaseKey: input.leaseKey, holderId: input.holderId, expiresAt: expiresAt.toISOString() }
    }
    const cur = await prisma.telegramRuntimeLease.findUnique({ where: { leaseKey: input.leaseKey } })
    return {
      acquired: false,
      reason: 'lease_held',
      leaseKey: input.leaseKey,
      expiresAt: cur ? cur.expiresAt.toISOString() : null,
      holderId: safeHolder(cur?.holderId), // truncated; never the token
    }
  }
  // Fallback (extremely rare race) — deny safely.
  return { acquired: false, reason: 'lease_held', leaseKey: input.leaseKey, expiresAt: null, holderId: null }
}

export async function renewLease(leaseKey: string, holderId: string, ttlSeconds?: number) {
  const ttl = clampTtl(ttlSeconds)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + ttl * 1000)
  // Renew ONLY if still active, NOT expired, and still ours.
  const r = await prisma.telegramRuntimeLease.updateMany({
    where: { leaseKey, holderId, status: 'active', expiresAt: { gte: now } },
    data: { renewedAt: now, expiresAt },
  })
  if (r.count === 1) return { renewed: true, leaseKey, expiresAt: expiresAt.toISOString() }
  const cur = await prisma.telegramRuntimeLease.findUnique({ where: { leaseKey } })
  const reason = !cur ? 'no_lease' : cur.holderId !== holderId ? 'lease_lost' : 'expired'
  return { renewed: false, reason, leaseKey, holderId: safeHolder(cur?.holderId) }
}

export async function releaseLease(leaseKey: string, holderId: string) {
  // Only the current holder may release (best-effort on shutdown).
  const r = await prisma.telegramRuntimeLease.updateMany({
    where: { leaseKey, holderId, status: 'active' },
    data: { status: 'released', expiresAt: new Date() },
  })
  return { released: r.count === 1, leaseKey }
}
