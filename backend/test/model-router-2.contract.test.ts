import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// MODEL-ROUTER-2 — source-scan contract: claude.service routes text through the admin config
// resolver and gates safely, WITHOUT removing the OpenAI/voice paths or faking providers.

const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'claude.service.ts'), 'utf8')

test('claude.service uses resolveAiModelForUseCase for text routing', () => {
  assert.ok(/resolveAiModelForUseCase\(/.test(SRC), 'calls the admin-config resolver')
  assert.ok(/TEXT_ACTION_TO_USECASE/.test(SRC), 'maps actionType → admin use-case')
  assert.ok(/lead_parsing: 'lead_parse'/.test(SRC), 'lead_parsing maps to lead_parse')
})

test('parseLeadText gates safely (no provider call on !ok) and records diagnostics', () => {
  const body = SRC.slice(SRC.indexOf('export async function parseLeadText'))
  const fn = body.slice(0, body.indexOf('\n}\n') + 2)
  assert.ok(/await resolveAiModelForUseCase\('lead_parse'/.test(fn), 'resolves lead_parse')
  assert.ok(/if \(!routed\.ok\)[\s\S]*?fallbackParse\(text\)/.test(fn), 'disabled/unsupported/key-missing → local fallback (no provider call)')
  assert.ok(/recordProviderOutcome\('lead_parse'/.test(fn), 'records provider outcome (diagnostics)')
  // uses the routed model (admin/env), not a hardcoded one
  assert.ok(/routed\.model/.test(fn), 'uses the resolved model')
})

test('requestClaudeJson gates mapped use-cases but leaves unmapped (weekly_report) on env routing', () => {
  const body = SRC.slice(SRC.indexOf('export async function requestClaudeJson'))
  const fn = body.slice(0, body.indexOf('\n}\n') + 2)
  assert.ok(/TEXT_ACTION_TO_USECASE\[req\.actionType\]/.test(fn), 'maps the request actionType')
  assert.ok(/if \(mappedUseCase\)/.test(fn), 'mapped → admin resolver; unmapped → env resolveModel')
  assert.ok(/resolveModel\(\{ actionType: req\.actionType/.test(fn), 'unmapped actionType keeps env/static resolveModel (weekly_report unaffected)')
  assert.ok(/throw new ProviderUnavailableError\(routed\.reason\)/.test(fn), 'gated mapped use-case fails safely with the reason')
})

test('OpenAI/Anthropic transport NOT removed — both gateway and direct paths remain', () => {
  assert.ok(/anthropic\/v1\/messages/.test(SRC), 'EU gateway anthropic path intact')
  assert.ok(/api\.anthropic\.com\/v1\/messages/.test(SRC), 'direct anthropic path intact')
  assert.ok(/computeGatewaySignature/.test(SRC), 'gateway HMAC signing intact')
})
