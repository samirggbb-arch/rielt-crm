import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Clients route/service ownership + response-mapper contract tests
// (ARCH-REFACTOR-1G.4 — replicates the 1G.3 Deals pattern for Clients.)
//
// Clients are notable for having a DUAL CODE PATH: Supabase-admin (production)
// and Prisma (fallback). Every ownership check must exist in BOTH paths. These
// tests assert source presence of `userId` / `user_id` filters in both.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

// ── 1. Routes mount authMiddleware ──────────────────────────────────────────

test('clients.routes.ts mounts authMiddleware at the router level', () => {
  const src = readSource('src/routes/clients.routes.ts')
  assert.ok(
    /import\s*\{\s*authMiddleware\s*\}\s*from\s*['"]\.\.\/middleware\/auth\.middleware['"]/.test(src),
    'must import authMiddleware',
  )
  assert.ok(
    /router\.use\(authMiddleware\)/.test(src),
    'router.use(authMiddleware) must protect every clients endpoint',
  )
})

test('clients.routes.ts exposes all 5 expected CRUD endpoints', () => {
  const src = readSource('src/routes/clients.routes.ts')
  const expected = [
    /router\.get\(\s*['"]\/['"]\s*,/,
    /router\.post\(\s*['"]\/['"]\s*,/,
    /router\.get\(\s*['"]\/:id['"]\s*,/,
    /router\.put\(\s*['"]\/:id['"]\s*,/,
    /router\.delete\(\s*['"]\/:id['"]\s*,/,
  ]
  for (const re of expected) {
    assert.ok(re.test(src), `missing route definition: ${re}`)
  }
})

// ── 2. Service-layer ownership (Supabase + Prisma dual path) ────────────────

test('clients.service.ts listClients filters by userId in BOTH Supabase and Prisma paths', () => {
  const src = readSource('src/services/clients.service.ts')
  const listBlock = src.match(/export async function listClients[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(listBlock.length > 0, 'listClients export not found')
  // Supabase path
  assert.ok(
    /\.eq\(['"]user_id['"]\s*,\s*userId\)/.test(listBlock),
    'Supabase listClients must filter by user_id',
  )
  // Prisma path
  assert.ok(
    /where:\s*Prisma\.ClientWhereInput\s*=\s*\{\s*userId\s*\}/.test(listBlock) ||
    /WhereInput\s*=\s*\{\s*userId\s*\}/.test(listBlock),
    'Prisma listClients must filter by userId',
  )
})

test('clients.service.ts getClient ownership gate (Supabase + Prisma)', () => {
  const src = readSource('src/services/clients.service.ts')
  const getBlock = src.match(/export async function getClient[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  // Supabase path: .eq('id', id).eq('user_id', userId)
  assert.ok(
    /\.eq\(['"]id['"]\s*,\s*id\)[\s\S]*?\.eq\(['"]user_id['"]\s*,\s*userId\)/.test(getBlock),
    'Supabase getClient must filter by id AND user_id',
  )
  // Prisma path: where: { id, userId }
  assert.ok(
    /prisma\.client\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(getBlock),
    'Prisma getClient must use where: { id, userId }',
  )
  assert.ok(
    /throw new Error\(['"]NOT_FOUND['"]\)/.test(getBlock),
    'getClient must throw NOT_FOUND on miss',
  )
})

test('clients.service.ts updateClient ownership gate (Supabase + Prisma)', () => {
  const src = readSource('src/services/clients.service.ts')
  const updateBlock = src.match(/export async function updateClient[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  // Supabase path: ownership pre-check via getClient + .eq('id', id).eq('user_id', userId) on update
  assert.ok(
    updateBlock.includes('getClient(id, userId)') ||
    /\.eq\(['"]id['"]\s*,\s*id\)[\s\S]*?\.eq\(['"]user_id['"]\s*,\s*userId\)/.test(updateBlock),
    'Supabase updateClient must verify ownership',
  )
  // Prisma path: ownership check + where: { id, userId } in update call
  assert.ok(
    /prisma\.client\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(updateBlock),
    'Prisma updateClient must verify ownership via findFirst { id, userId }',
  )
  assert.ok(
    /prisma\.client\.update\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(updateBlock),
    'Prisma updateClient must use where: { id, userId } in update call',
  )
})

test('clients.service.ts deleteClient ownership gate (Supabase + Prisma)', () => {
  const src = readSource('src/services/clients.service.ts')
  const deleteBlock = src.match(/export async function deleteClient[\s\S]*?(?=\nexport |\n$)/)?.[0] ?? ''
  // Supabase path: getClient pre-check + .eq('id', id).eq('user_id', userId) on delete
  assert.ok(
    deleteBlock.includes('getClient(id, userId)') ||
    /\.eq\(['"]id['"]\s*,\s*id\)[\s\S]*?\.eq\(['"]user_id['"]\s*,\s*userId\)/.test(deleteBlock),
    'Supabase deleteClient must verify ownership',
  )
  // Prisma path
  assert.ok(
    /prisma\.client\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(deleteBlock),
    'Prisma deleteClient must verify ownership',
  )
  assert.ok(
    /prisma\.client\.delete\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(deleteBlock),
    'Prisma deleteClient must use where: { id, userId } in delete call',
  )
})

test('clients.service.ts createClient attaches userId (Supabase + Prisma)', () => {
  const src = readSource('src/services/clients.service.ts')
  const createBlock = src.match(/export async function createClient[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  // Supabase path: user_id field on insert
  assert.ok(
    /user_id:\s*userId/.test(createBlock),
    'Supabase createClient must set user_id on insert',
  )
  // Prisma path: userId on data
  assert.ok(
    /prisma\.client\.create\(\s*\{\s*data:\s*\{[\s\S]*?\.{3}data[\s\S]*?\buserId\b/.test(createBlock) ||
    /prisma\.client\.create\(\s*\{\s*data:\s*\{[\s\S]*?\buserId\b/.test(createBlock),
    'Prisma createClient must set userId on the new row',
  )
})

// ── 3. Controller passes req.userId! to every service call ──────────────────

test('clients.controller.ts passes req.userId! to every clientsService call (no bypass)', () => {
  const src = readSource('src/controllers/clients.controller.ts')
  const serviceCalls = src.match(/clientsService\.\w+\([^)]*\)/g) ?? []
  assert.ok(serviceCalls.length > 0, 'controller must call clientsService')
  for (const call of serviceCalls) {
    // listClients takes { userId, ... }; others take (id, userId).
    assert.ok(
      call.includes('userId') || call.includes('req.userId!'),
      `service call ${call} must include req.userId — no ownership bypass`,
    )
  }
})

test('clients.controller.ts update/remove map NOT_FOUND → HTTP 404', () => {
  const src = readSource('src/controllers/clients.controller.ts')
  for (const fn of ['update', 'remove']) {
    const re = new RegExp(
      `export async function ${fn}[\\s\\S]*?err\\.message === ['"]NOT_FOUND['"][\\s\\S]*?res\\.status\\(404\\)`,
    )
    assert.ok(re.test(src), `${fn} must map NOT_FOUND → 404`)
  }
})

// ── 4. Response mapper (Supabase row → API shape) ───────────────────────────

const EXPECTED_CLIENT_FIELDS = [
  'id', 'fullName', 'phone', 'email', 'status', 'budget', 'notes', 'createdAt', 'updatedAt',
] as const

test('clients.service.ts mapClientRow exposes all 9 frontend-expected fields', () => {
  const src = readSource('src/services/clients.service.ts')
  const mapBlock = src.match(/function mapClientRow\([\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(mapBlock.length > 0, 'mapClientRow not found')
  for (const field of EXPECTED_CLIENT_FIELDS) {
    const re = new RegExp(`\\b${field}:\\s`)
    assert.ok(re.test(mapBlock), `mapClientRow must include "${field}" — frontend depends on it`)
  }
})

test('clients.service.ts mapClientRow maps Supabase snake_case → camelCase correctly', () => {
  const src = readSource('src/services/clients.service.ts')
  const mapBlock = src.match(/function mapClientRow\([\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(/fullName:\s*row\.full_name/.test(mapBlock), 'fullName must map row.full_name')
  assert.ok(/createdAt:\s*row\.created_at/.test(mapBlock), 'createdAt must map row.created_at')
  assert.ok(/updatedAt:\s*row\.updated_at/.test(mapBlock), 'updatedAt must map row.updated_at')
})
