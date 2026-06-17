import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// CLIENT-DETAIL-PAGE-AUDIT-1 — the client status labels must come from ONE shared source
// across list / quick-view / detail / create-edit form. Previously the form had an inline
// copy with a "Теплый" (no ё) vs the shared "Тёплый" mismatch. Also: detail surfaces must
// hide synthetic Telegram/placeholder emails via the shared formatEmail helper.

const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const CONSTANTS = read('src/features/clients/constants.ts')
const FORM = read('src/features/clients/components/ClientForm.tsx')
const DETAIL = read('src/features/clients/pages/ClientEditPage.tsx')
const QUICKVIEW = read('src/features/clients/components/ClientQuickView.tsx')

test('clients constants expose a single shared STATUS_OPTIONS derived from STATUS_LABELS', () => {
  assert.ok(/export const STATUS_OPTIONS/.test(CONSTANTS), 'STATUS_OPTIONS exported')
  assert.ok(/Warm: 'Тёплый'/.test(CONSTANTS), 'canonical "Тёплый" (with ё) is the shared label')
})

test('client form uses the shared STATUS_OPTIONS, not an inline copy with the "Теплый" mismatch', () => {
  assert.ok(/import \{ STATUS_OPTIONS \} from '@\/features\/clients\/constants'/.test(FORM), 'form imports shared STATUS_OPTIONS')
  assert.ok(!/'Теплый'/.test(FORM), 'no inline "Теплый" (missing ё) in the form')
  assert.ok(!/const STATUS_OPTIONS = \[/.test(FORM), 'no inline STATUS_OPTIONS array in the form')
})

test('client detail page uses the shared STATUS_LABELS (no inline duplicate map)', () => {
  assert.ok(/import \{ STATUS_LABELS \} from '@\/features\/clients\/constants'/.test(DETAIL), 'detail imports shared STATUS_LABELS')
  assert.ok(!/const STATUS_LABELS: Record<ClientStatus, string> = \{/.test(DETAIL), 'no inline STATUS_LABELS map in the detail page')
})

test('client detail + quick-view hide synthetic Telegram/placeholder emails via formatEmail', () => {
  for (const [name, src] of [['detail', DETAIL], ['quick-view', QUICKVIEW]] as const) {
    assert.ok(/formatEmail\(/.test(src), `${name} uses formatEmail (synthetic emails are nullified)`)
    assert.ok(!/\{client\.email\}/.test(src), `${name} does not render the raw client.email`)
  }
})
