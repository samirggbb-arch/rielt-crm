import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TASK-LIST-DETAIL-UX-AUDIT-1 — task status/priority labels come from ONE shared source.
// The list (TasksPage) and quick-view already import them; lock the create panel onto the
// same shared PRIORITY_OPTIONS so the dropdown can't drift from the badges (the recurring
// ё-style mismatch that bit the property + client modules).

const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const CONSTANTS = read('src/features/tasks/constants.ts')
const CREATE = read('src/features/tasks/components/CreateTaskPanel.tsx')
const LIST = read('src/features/tasks/pages/TasksPage.tsx')
const QUICKVIEW = read('src/features/tasks/components/TaskQuickView.tsx')

test('tasks constants expose shared STATUS_LABELS + PRIORITY_OPTIONS', () => {
  assert.ok(/export const STATUS_LABELS/.test(CONSTANTS) && /export const PRIORITY_OPTIONS/.test(CONSTANTS), 'shared label maps present')
})

test('create panel uses shared PRIORITY_OPTIONS, not inline <option> labels', () => {
  assert.ok(/import \{ PRIORITY_OPTIONS \} from '@\/features\/tasks\/constants'/.test(CREATE), 'create panel imports shared PRIORITY_OPTIONS')
  assert.ok(/PRIORITY_OPTIONS\.map\(/.test(CREATE), 'renders the shared options')
  assert.ok(!/<option value="low">/.test(CREATE), 'no inline hard-coded priority <option> remain')
})

test('list + quick-view render labels from the shared constants', () => {
  assert.ok(/from '@\/features\/tasks\/constants'/.test(LIST), 'list imports shared label constants')
  assert.ok(/from '@\/features\/tasks\/constants'/.test(QUICKVIEW), 'quick-view imports shared label constants')
})
