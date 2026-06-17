import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// DEMO-READY-CRM-FLOW-1 — two core deal surfaces leaked RAW enum keys to the realtor:
//  • DealEditPage related-task list rendered {task.priority} → "low/normal/high"
//  • DealForm client picker rendered ({c.status}) → "(Hot)"
// Both now render Russian labels from a shared source. Lock against regression.

const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const CONSTANTS = read('src/features/deals/constants.ts')
const DEAL_EDIT = read('src/features/deals/pages/DealEditPage.tsx')
const DEAL_FORM = read('src/features/deals/components/DealForm.tsx')

test('shared DEAL_TASK_PRIORITY_LABELS exists (low/normal/high → Russian)', () => {
  const block = CONSTANTS.match(/DEAL_TASK_PRIORITY_LABELS[\s\S]*?\}/)?.[0] ?? ''
  for (const [k, v] of [['low', 'Низкий'], ['normal', 'Обычный'], ['high', 'Высокий']]) {
    assert.ok(block.includes(`${k}:`) && block.includes(`'${v}'`), `${k} → "${v}"`)
  }
})

test('deal detail task list no longer leaks the raw priority key', () => {
  assert.ok(/DEAL_TASK_PRIORITY_LABELS\[task\.priority\]/.test(DEAL_EDIT), 'task priority rendered via the shared label map')
  assert.ok(!/Без даты'\}\s*·\s*\{task\.priority\}/.test(DEAL_EDIT), 'no raw {task.priority} in the task meta line')
})

test('deal client picker shows the Russian client status, not the raw "(Hot)" key', () => {
  assert.ok(/CLIENT_STATUS_LABELS\[c\.status as ClientStatus\]/.test(DEAL_FORM), 'client status rendered via the shared label map')
  assert.ok(!/\(\{c\.status\}\)/.test(DEAL_FORM), 'no raw ({c.status}) in the client option')
})
