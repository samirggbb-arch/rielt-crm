import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scrubAuditMetadata } from '../src/services/audit-log.service'

test('scrubAuditMetadata redacts all sensitive key fragments', () => {
  const input = {
    token: 'abc123',
    jwt: 'header.payload.sig',
    cookie: 'session=xyz',
    authorization: 'Bearer tok',
    initData: 'tg-init-data',
    hash: 'deadbeef',
    password: 'hunter2',
    apiKey: 'sk-1234',
    botToken: '123:ABC',
    card: '4111111111111111',
    paymentMethod: 'pm_xxx',
    secret: 'my-secret',
    credential: 'cred-value',
  }
  const result = scrubAuditMetadata(input)
  for (const key of Object.keys(input)) {
    assert.equal(result[key], '[REDACTED]', `expected ${key} to be redacted`)
  }
})

test('scrubAuditMetadata preserves safe fields', () => {
  const input = {
    userId: 'user-123',
    action: 'lead.created',
    success: true,
    duration_ms: 42,
  }
  const result = scrubAuditMetadata(input)
  assert.equal(result['userId'], 'user-123')
  assert.equal(result['action'], 'lead.created')
  assert.equal(result['success'], true)
  assert.equal(result['duration_ms'], 42)
})

test('scrubAuditMetadata recursively scrubs nested objects', () => {
  const input = {
    context: {
      token: 'nested-token',
      userId: 'user-456',
    },
  }
  const result = scrubAuditMetadata(input)
  const nested = result['context'] as Record<string, unknown>
  assert.equal(nested['token'], '[REDACTED]')
  assert.equal(nested['userId'], 'user-456')
})

test('scrubAuditMetadata does not crash on empty object', () => {
  const result = scrubAuditMetadata({})
  assert.deepEqual(result, {})
})

test('scrubAuditMetadata matches case-insensitive and underscore-normalized keys', () => {
  const input = {
    API_KEY: 'should-redact',
    BOT_TOKEN: 'should-redact',
    PAYMENT_METHOD: 'should-redact',
    safeField: 'keep-me',
  }
  const result = scrubAuditMetadata(input)
  assert.equal(result['API_KEY'], '[REDACTED]')
  assert.equal(result['BOT_TOKEN'], '[REDACTED]')
  assert.equal(result['PAYMENT_METHOD'], '[REDACTED]')
  assert.equal(result['safeField'], 'keep-me')
})
