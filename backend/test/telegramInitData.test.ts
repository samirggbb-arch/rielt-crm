import assert from 'node:assert/strict'
import { test } from 'node:test'
import crypto from 'crypto'
import { verifyTelegramInitData } from '../src/utils/telegramInitData'

const FAKE_BOT_TOKEN = 'test-bot-token-for-unit-tests'

function buildValidInitData(userId: number, authDate: number, botToken = FAKE_BOT_TOKEN): string {
  const userJson = JSON.stringify({ id: userId, first_name: 'Test' })
  const params = new URLSearchParams()
  params.set('auth_date', String(authDate))
  params.set('user', userJson)

  const sorted = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
  const dataCheckString = sorted.map(([k, v]) => `${k}=${v}`).join('\n')

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest()
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex')

  params.set('hash', hash)
  return params.toString()
}

test('verifyTelegramInitData accepts valid initData and returns parsed fields', () => {
  const now = Math.floor(Date.now() / 1000)
  const raw = buildValidInitData(123456789, now)

  const result = verifyTelegramInitData(raw, FAKE_BOT_TOKEN)

  assert.equal(result.telegramUserId, 123456789)
  assert.equal(result.firstName, 'Test')
  assert.equal(result.authDate, now)
})

test('verifyTelegramInitData rejects tampered hash with INVALID_TELEGRAM_INIT_DATA', () => {
  const now = Math.floor(Date.now() / 1000)
  const raw = buildValidInitData(999, now)
  const tampered = raw.replace(/hash=[0-9a-f]+/, 'hash=' + '0'.repeat(64))

  assert.throws(
    () => verifyTelegramInitData(tampered, FAKE_BOT_TOKEN),
    (err: unknown) => err instanceof Error && err.message === 'INVALID_TELEGRAM_INIT_DATA',
  )
})

test('verifyTelegramInitData rejects auth_date older than 24h with TELEGRAM_INIT_DATA_EXPIRED', () => {
  const expiredDate = Math.floor(Date.now() / 1000) - 86401
  const raw = buildValidInitData(123, expiredDate)

  assert.throws(
    () => verifyTelegramInitData(raw, FAKE_BOT_TOKEN),
    (err: unknown) => err instanceof Error && err.message === 'TELEGRAM_INIT_DATA_EXPIRED',
  )
})

test('verifyTelegramInitData rejects initData without hash field with MISSING_HASH', () => {
  const now = Math.floor(Date.now() / 1000)
  const raw = buildValidInitData(123, now).replace(/&?hash=[^&]+/, '')

  assert.throws(
    () => verifyTelegramInitData(raw, FAKE_BOT_TOKEN),
    (err: unknown) => err instanceof Error && err.message === 'MISSING_HASH',
  )
})
