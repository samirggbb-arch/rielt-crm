import { PrismaClient, Prisma } from '@prisma/client'
import { logger } from '../utils/logger'

const prisma = new PrismaClient()

export interface AuditEvent {
  eventType: string
  category: string
  actorUserId?: string
  targetUserId?: string
  entityType?: string
  entityId?: string
  severity?: 'info' | 'warn' | 'error' | 'critical'
  ip?: string
  userAgent?: string
  metadata?: Record<string, unknown>
}

const SENSITIVE_FRAGMENTS = [
  'token', 'jwt', 'cookie', 'authorization', 'initdata', 'hash',
  'password', 'apikey', 'bottoken', 'card', 'paymentmethod', 'secret', 'credential',
]

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_\-]/g, '')
}

function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key)
  return SENSITIVE_FRAGMENTS.some((fragment) => normalized.includes(fragment))
}

export function scrubAuditMetadata(
  metadata: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(metadata)) {
    if (isSensitiveKey(key)) {
      result[key] = '[REDACTED]'
    } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = scrubAuditMetadata(value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }
  return result
}

export async function auditLog(event: AuditEvent): Promise<void> {
  const scrubbedMetadata = scrubAuditMetadata(event.metadata ?? {})

  try {
    await prisma.platformAuditLog.create({
      data: {
        eventType: event.eventType,
        category: event.category,
        actorUserId: event.actorUserId,
        targetUserId: event.targetUserId,
        entityType: event.entityType,
        entityId: event.entityId,
        severity: event.severity ?? 'info',
        ip: event.ip,
        userAgent: event.userAgent,
        metadata: scrubbedMetadata as Prisma.InputJsonValue,
      },
    })
  } catch (err) {
    logger.info('[AUDIT_INSERT_FAILED]', {
      eventType: event.eventType,
      category: event.category,
      actorUserId: event.actorUserId,
      error: err instanceof Error ? err.message : String(err),
    })
    logger.info('[AUDIT]', {
      eventType: event.eventType,
      category: event.category,
      actorUserId: event.actorUserId,
      severity: event.severity ?? 'info',
      metadata: scrubbedMetadata,
    })
  }
}

export function auditLogFireAndForget(event: AuditEvent): void {
  auditLog(event).catch((err) => {
    logger.info('[AUDIT_FIRE_AND_FORGET_FAILED]', {
      eventType: event.eventType,
      error: err instanceof Error ? err.message : String(err),
    })
  })
}
