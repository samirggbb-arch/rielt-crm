import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ADMIN-AI-PROVIDER-CONTROL-1 — the AiProviderConfig table must be ADDITIVE (own table, no
// relation to / alteration of existing tables) and store NO secrets.

const REPO = path.join(__dirname, '..')

test('AiProviderConfig model exists, additive, free-form strings, no relation, no secret columns', () => {
  const schema = fs.readFileSync(path.join(REPO, 'prisma', 'schema.prisma'), 'utf8')
  const block = schema.match(/model AiProviderConfig \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'AiProviderConfig model present')
  assert.ok(/@@map\("ai_provider_configs"\)/.test(block), 'maps to ai_provider_configs')
  assert.ok(/useCase\s+String\s+@unique/.test(block), 'useCase is unique')
  assert.ok(/provider\s+String/.test(block), 'provider is free-form String (additive)')
  assert.ok(!/@relation/.test(block), 'no relation to existing models (additive)')
  // never a secret COLUMN (strip `//` comments first so explanatory text doesn't self-trip)
  const cols = block.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
  assert.ok(!/(apiKey|secret|token|password)/i.test(cols), 'no secret columns')
})

test('migration is additive — CREATE TABLE only, no destructive ops on existing tables', () => {
  const dir = path.join(REPO, 'prisma', 'migrations', '20260618120000_add_ai_provider_config')
  const sql = fs.readFileSync(path.join(dir, 'migration.sql'), 'utf8')
  assert.ok(/CREATE TABLE "ai_provider_configs"/.test(sql), 'creates ai_provider_configs')
  assert.ok(!/DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM/.test(sql), 'no destructive ops')
  assert.ok(!/ALTER TABLE "(?!ai_provider_configs)/.test(sql), 'does not alter existing tables')
  // strip `--` SQL comments so the explanatory header doesn't self-trip the secret check
  const ddl = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
  assert.ok(!/(apiKey|secret|token|password)/i.test(ddl), 'no secret columns in the table')
})
