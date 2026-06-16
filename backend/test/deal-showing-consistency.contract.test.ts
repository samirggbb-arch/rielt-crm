import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// DEALS-SHOWINGS-FLOW-AUDIT-1 — the SAME showing must read the same in the kanban "Показы"
// tab and in ShowingQuickView. The kanban previously had a divergent local result map
// ("Не понравилось"/"Предложение", missing completed/cancelled) vs the shared
// SHOWING_UPDATE_STATUS_LABELS ("Не подошло"/"Офер"). Also: a deal edit must not wipe the
// linked client/property (the edit PATCH omits them; the backend updateDeal is partial).

const REPO = path.join(__dirname, '..', '..')
const readFront = (rel: string) => fs.readFileSync(path.join(REPO, 'frontend', rel), 'utf8')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

const CONSTANTS = readFront('src/features/deals/constants.ts')
const KANBAN = readFront('src/features/deals/pages/DealsKanbanPage.tsx')
const QUICKVIEW = readFront('src/features/deals/components/ShowingQuickView.tsx')
const DEAL_EDIT = readFront('src/features/deals/pages/DealEditPage.tsx')
const DEALS_SERVICE = readBack('src/services/deals.service.ts')

test('shared SHOWING_UPDATE_STATUS_LABELS is the superset incl. completed/cancelled', () => {
  const block = CONSTANTS.match(/SHOWING_UPDATE_STATUS_LABELS[\s\S]*?\}/)?.[0] ?? ''
  for (const [k, v] of [['not_liked', 'Не подошло'], ['offer', 'Офер'], ['completed', 'Проведён'], ['cancelled', 'Отменён']]) {
    assert.ok(block.includes(`${k}:`) && block.includes(`'${v}'`), `${k} → "${v}" present in the shared map`)
  }
})

test('kanban showings use the shared label map (no divergent local showing-result map)', () => {
  // Strip // comments — only the executable label map matters (deal-STAGE "Предложение" is an
  // intentional, separately-documented kanban label and is out of scope here).
  const code = KANBAN.replace(/^\s*\/\/.*$/gm, '')
  assert.ok(/SHOWING_RESULT_LABELS = SHOWING_UPDATE_STATUS_LABELS/.test(code), 'kanban showing labels point at the shared source')
  assert.ok(!/'Не понравилось'/.test(code), 'no divergent showing label "Не понравилось" in the kanban code')
  // The old local showing-result object literal (not_liked: 'Не понравилось') must be gone.
  assert.ok(!/not_liked:\s*'Не понравилось'/.test(code), 'the divergent local showing-result map is gone')
})

test('ShowingQuickView renders the shared showing-status labels (same source as the kanban)', () => {
  assert.ok(/SHOWING_UPDATE_STATUS_LABELS/.test(QUICKVIEW), 'quick-view uses the shared label source')
})

test('deal edit PATCH omits clientId/propertyId → linked client/property preserved on edit', () => {
  const block = DEAL_EDIT.match(/dealsApi\.update\(id,\s*\{[\s\S]*?\}\)/)?.[0] ?? ''
  assert.ok(block.length > 0, 'deal edit update call present')
  assert.ok(!/clientId/.test(block), 'edit payload must not send clientId (would risk a wipe)')
  assert.ok(!/propertyId/.test(block), 'edit payload must not send propertyId')
  // Backend updateDeal is a true partial: clientId/propertyId only written when present.
  const upd = DEALS_SERVICE.match(/export async function updateDeal[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(/if \('clientId' in input\)/.test(upd), 'updateDeal only writes clientId when provided')
  assert.ok(/if \('propertyId' in input\)/.test(upd), 'updateDeal only writes propertyId when provided')
})
