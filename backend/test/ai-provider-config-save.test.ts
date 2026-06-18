import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  getAiProviderConfig,
  listProviderConfigs,
  updateProviderConfig,
  recordProviderOutcome,
} from '../src/services/aiProviderConfig.service'

// ADMIN-AI-PROVIDER-SAVE-DEFAULT-FIX-1 — saving a useCase must materialise a DB override row even
// when the values equal the env defaults, flip GET source env_default → db, and NOT wipe
// diagnostics. Stateful fake prisma (no real DB).

function statefulPrisma() {
  const rows: Record<string, unknown>[] = []
  return {
    rows,
    prisma: {
      aiProviderConfig: {
        findUnique: async ({ where }: { where: { useCase: string } }) => rows.find((r) => r['useCase'] === where.useCase) ?? null,
        findMany: async () => rows.slice(),
        upsert: async ({ where, create, update }: { where: { useCase: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
          let row = rows.find((r) => r['useCase'] === where.useCase)
          if (row) Object.assign(row, update)
          else { row = { ...create }; rows.push(row) }
          return row
        },
        updateMany: async ({ where, data }: { where: { useCase: string }; data: Record<string, unknown> }) => {
          const row = rows.find((r) => r['useCase'] === where.useCase)
          if (row) Object.assign(row, data)
          return { count: row ? 1 : 0 }
        },
      },
    } as never,
  }
}

test('GET returns source env_default when no DB row exists', async () => {
  const fp = statefulPrisma()
  const cfg = await getAiProviderConfig('lead_parse', { prisma: fp.prisma })
  assert.equal(cfg.source, 'env_default')
  assert.equal(fp.rows.length, 0)
})

test('Save with values EQUAL to env defaults creates a DB row; GET then shows source db', async () => {
  const fp = statefulPrisma()
  await updateProviderConfig('lead_parse', { provider: 'anthropic', model: 'claude-sonnet-4-6', enabled: true }, 'admin-1', { prisma: fp.prisma })
  assert.equal(fp.rows.length, 1, 'a DB override row was created even though values == env defaults')
  const list = await listProviderConfigs({ prisma: fp.prisma })
  const lead = list.find((v) => v.useCase === 'lead_parse')!
  assert.equal(lead.source, 'db', 'badge flips env по умолчанию → из БД')
  assert.equal(lead.provider, 'anthropic')
  assert.equal(lead.model, 'claude-sonnet-4-6')
  assert.equal(lead.enabled, true)
})

test('Changing the model updates the row; back to default keeps the DB row/source db', async () => {
  const fp = statefulPrisma()
  await updateProviderConfig('lead_parse', { provider: 'anthropic', model: 'claude-sonnet-4-6', enabled: true }, 'admin-1', { prisma: fp.prisma })
  await updateProviderConfig('lead_parse', { provider: 'anthropic', model: 'claude-haiku-4-5-20251001', enabled: true }, 'admin-1', { prisma: fp.prisma })
  assert.equal(fp.rows.length, 1)
  assert.equal((await getAiProviderConfig('lead_parse', { prisma: fp.prisma })).model, 'claude-haiku-4-5-20251001')
  // back to env-default value — still a DB row (source db), not removed
  await updateProviderConfig('lead_parse', { provider: 'anthropic', model: 'claude-sonnet-4-6', enabled: true }, 'admin-1', { prisma: fp.prisma })
  const cfg = await getAiProviderConfig('lead_parse', { prisma: fp.prisma })
  assert.equal(cfg.source, 'db')
  assert.equal(cfg.model, 'claude-sonnet-4-6')
  assert.equal(fp.rows.length, 1)
})

test('Save does NOT wipe diagnostics (lastSuccessAt/lastErrorAt preserved)', async () => {
  const fp = statefulPrisma()
  await updateProviderConfig('lead_parse', { provider: 'anthropic', model: 'claude-sonnet-4-6', enabled: true }, 'admin-1', { prisma: fp.prisma })
  await recordProviderOutcome('lead_parse', { ok: true }, { prisma: fp.prisma })
  const lastSuccessBefore = fp.rows[0]['lastSuccessAt']
  assert.ok(lastSuccessBefore, 'diagnostics set')
  await updateProviderConfig('lead_parse', { provider: 'anthropic', model: 'claude-haiku-4-5-20251001', enabled: false }, 'admin-1', { prisma: fp.prisma })
  assert.equal(fp.rows[0]['lastSuccessAt'], lastSuccessBefore, 'lastSuccessAt preserved across a save')
  assert.equal(fp.rows[0]['model'], 'claude-haiku-4-5-20251001', 'model updated')
  assert.equal(fp.rows[0]['enabled'], false, 'enabled updated')
})

test('persisted row + response carry NO secrets', async () => {
  const fp = statefulPrisma()
  await updateProviderConfig('voice_transcription', { provider: 'openai', model: 'whisper-1', enabled: true }, 'admin-1', { prisma: fp.prisma })
  const list = await listProviderConfigs({ prisma: fp.prisma })
  assert.ok(!/(apiKey|secret|token|sk-|password)/i.test(JSON.stringify(fp.rows)), 'no secret in the stored row')
  assert.ok(!/(apiKey|secret|token|sk-|password)/i.test(JSON.stringify(list)), 'no secret in the GET response')
})
