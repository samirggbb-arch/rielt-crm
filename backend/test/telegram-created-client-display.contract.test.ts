import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-AI-CRM-DEMO-FLOW-1 — cross-layer contract for how a Telegram-created client
// renders in the web CRM. The bot stamps a SYNTHETIC email + a Telegram source note;
// the web must (a) HIDE that fake email everywhere and (b) show a clean "Telegram" source
// badge + a real status label — never raw notes / fake email / raw enum. This pins the
// backend format ↔ frontend display together so they can't silently drift apart.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readFront = (rel: string) => fs.readFileSync(path.join(REPO, 'frontend', rel), 'utf8')

const TG_SERVICE = readBack('src/services/telegram.service.ts')
const FORMAT_CONTACT = readFront('src/utils/formatContact.ts')
const CLIENT_EDIT = readFront('src/features/clients/pages/ClientEditPage.tsx')
const CLIENT_CONSTANTS = readFront('src/features/clients/constants.ts')

test('bot stamps a synthetic email + a Telegram source note + a valid status', () => {
  const block = TG_SERVICE.match(/export async function createLeadFromTelegram[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'createLeadFromTelegram present')
  assert.ok(/email = `telegram-\$\{input\.chatId\}-\$\{Date\.now\(\)\}@rieltcrm\.local`/.test(block), 'synthetic email is telegram-…@rieltcrm.local')
  assert.ok(/'Источник: Telegram-бот'/.test(block), 'notes carry the Telegram source marker')
  assert.ok(/status: 'Hot'/.test(block), 'a new Telegram lead is a valid ClientStatus (Hot), not a raw value')
})

test('frontend formatEmail hides exactly that synthetic format (no fake email leaks)', () => {
  assert.ok(/telegram-/.test(FORMAT_CONTACT) && /@rieltcrm\.local/.test(FORMAT_CONTACT), 'formatEmail filters telegram- and @rieltcrm.local')
  // Both signals the bot can stamp (@rieltcrm.local / @comisio.local) are filtered.
  assert.ok(/@comisio\.local/.test(FORMAT_CONTACT), 'formatEmail also filters @comisio.local')
})

test('Telegram source note renders as a clean "Telegram" badge (not raw notes)', () => {
  const block = CLIENT_EDIT.match(/function sourceFor[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'sourceFor present')
  assert.ok(/includes\('telegram'\)[\s\S]*?label: 'Telegram'/.test(block), 'notes containing telegram → a "Telegram" source label')
})

test('the Hot status the bot sets has a Russian label (no raw enum on the client surface)', () => {
  assert.ok(/Hot: 'Горячий'/.test(CLIENT_CONSTANTS), 'Hot → "Горячий" in the shared client status labels')
})
