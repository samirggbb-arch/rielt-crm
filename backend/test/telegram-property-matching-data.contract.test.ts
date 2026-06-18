import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — source-scan contracts for the READ-ONLY bot-scoped
// matching data endpoints (client context + property search). They must be bot-secret guarded,
// resolve chatId→userId server-side, filter by userId (tenant scoping), and never write or leak
// secrets. No schema change / no migration.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

test('routes: bot-scoped read-only client-context + property-search are registered (GET)', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.get\('\/bot\/clients\/:clientId\/context',\s*telegramController\.botClientContext\)/.test(routes), 'GET client context route')
  assert.ok(/router\.get\('\/bot\/properties\/search',\s*telegramController\.botSearchProperties\)/.test(routes), 'GET property search route')
})

test('controllers: both endpoints are bot-secret guarded and read-only', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  for (const fn of ['botClientContext', 'botSearchProperties']) {
    const block = ctrl.match(new RegExp(`export async function ${fn}\\([\\s\\S]*?\\n}`))?.[0] ?? ''
    assert.ok(block.length > 0, `${fn} present`)
    assert.ok(/hasBotAccess\(req\)/.test(block), `${fn} guarded by hasBotAccess`)
    assert.ok(!/req\.body/.test(block), `${fn} reads no request body (GET)`)
    assert.ok(!/\.(create|update|delete|upsert|createMany|updateMany|deleteMany)\(/.test(block), `${fn} performs no write`)
  }
})

test('service: client context is userId-scoped, masked, read-only', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function getClientContextForChat[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'getClientContextForChat present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/userId:\s*settings\.userId/.test(block), 'client query scoped by userId')
  assert.ok(/maskPhoneForDisplay\(/.test(block), 'phone is masked (no raw PII)')
  assert.ok(!/\.(create|update|delete|upsert)\(/.test(block), 'no write')
})

test('service: property search is userId-scoped, active-only, compact, read-only', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function searchPropertiesForChat[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'searchPropertiesForChat present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/userId:\s*settings\.userId/.test(block), 'property query scoped by userId')
  assert.ok(/status:\s*'active'/.test(block), 'only active properties')
  assert.ok(/listingCategory === 'rent' \? 'rent' : 'sale'/.test(block), 'maps listingCategory → dealType')
  assert.ok(/take:\s*cap/.test(block) && /Math\.min\(50/.test(block), 'bounded result size')
  assert.ok(!/\.(create|update|delete|upsert)\(/.test(block), 'no write')
})

test('no migration / no schema change shipped with this block', () => {
  // the endpoints reuse the existing Client/Deal/Property models — assert no new migration dir was
  // added for property matching (defensive; this task forbids migrations).
  const migDir = path.join(REPO, 'backend', 'prisma', 'migrations')
  const dirs = fs.existsSync(migDir) ? fs.readdirSync(migDir) : []
  assert.ok(!dirs.some((d) => /property.?match|bot.?matching/i.test(d)), 'no property-matching migration added')
})
