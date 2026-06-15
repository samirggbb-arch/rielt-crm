import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// AI-LEAD-PHONE-NORMALIZED-DEDUPE-1 — source-scan contracts: the bot client search
// matches existing clients by NORMALIZED Russian phone (format-agnostic) BEFORE the
// name/substring search, strictly user-scoped, with NO schema change and no provider.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

test('phone util is pure (no I/O / provider / ledger) and exports the canonical normalizer + matcher', () => {
  const src = readBack('src/utils/phone.ts')
  assert.ok(/export function normalizeRuPhone/.test(src), 'normalizeRuPhone exported')
  assert.ok(/export function matchClientsByNormalizedPhone/.test(src), 'matchClientsByNormalizedPhone exported')
  assert.ok(!/\bfetch\s*\(|prisma|anthropic|claude|spendAiCredits|aiUsageLedger/i.test(src), 'phone util is pure (no I/O/provider/ledger)')
})

test('searchClientsForChat does NORMALIZED phone matching first, user-scoped, then the existing search', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function searchClientsForChat[\s\S]*?\n}\n/)?.[0] ?? ''
  assert.ok(block.length > 0, 'searchClientsForChat present')
  assert.ok(/normalizeRuPhone\(q\)/.test(block), 'normalizes the query to decide if it is a phone')
  assert.ok(/matchClientsByNormalizedPhone\(/.test(block), 'matches stored phones by normalized form')
  // Strict user scoping — never leaks another user's clients.
  assert.ok(/prisma\.client\.findMany\(\{[\s\S]*?where:\s*\{\s*userId:\s*settings\.userId/.test(block), 'phone lookup is scoped to the resolved userId')
  assert.ok(!/req\.body|req\.query/.test(block), 'service never trusts a userId from the request')
  // Phone matches take priority over the name/substring results.
  const phoneIdx = block.indexOf('phoneMatches')
  const baseIdx = block.indexOf('listClients(')
  assert.ok(phoneIdx > 0 && phoneIdx < baseIdx, 'phone matches resolved before (priority over) the name search')
  assert.ok(/\[\.\.\.phoneMatches, \.\.\.base\]/.test(block), 'merge order puts phone matches first')
  // No provider/ledger introduced into the search path.
  assert.ok(!/anthropic|claude|spendAiCredits|aiUsageLedger/i.test(block), 'search stays deterministic (no provider/ledger)')
})

test('no schema change — Client model gains no normalizedPhone column in this task', () => {
  const schema = readBack('prisma/schema.prisma')
  assert.ok(!/normalizedPhone|normalized_phone/i.test(schema), 'no normalizedPhone column added')
})
