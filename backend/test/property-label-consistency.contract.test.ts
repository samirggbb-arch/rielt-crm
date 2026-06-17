import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// PROPERTY-LIST-DETAIL-UX-POLISH-1 — the create modal, edit form, and the list/quick-view
// display must show the SAME type/status labels. Previously the edit form (PropertyForm)
// had its own inline labels ("Коммерческая"/"Земельный участок"/"Активный"/"Зарезервирован")
// that diverged from the shared constants the rest of the module uses. Lock the single source.

const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const CONSTANTS = read('src/features/properties/constants.ts')
const FORM = read('src/features/properties/components/PropertyForm.tsx')
const MODAL = read('src/features/properties/components/CreatePropertyModal.tsx')

test('constants expose a single shared status-options source (rent-aware)', () => {
  assert.ok(/export function propertyStatusOptions\(rentLike: boolean\)/.test(CONSTANTS), 'propertyStatusOptions exported')
  // Rent overrides mirror the display helper (statusLabel): Сдаётся / Занято / Освобождается.
  for (const w of ['Сдаётся', 'Занято', 'Освобождается']) {
    assert.ok(CONSTANTS.includes(w), `rent override "${w}" present in the shared source`)
  }
})

test('edit form (PropertyForm) uses the shared label source, not its own inline labels', () => {
  assert.ok(/import \{ TYPE_OPTIONS, propertyStatusOptions \}/.test(FORM), 'imports shared TYPE_OPTIONS + propertyStatusOptions')
  assert.ok(/propertyStatusOptions\(/.test(FORM), 'builds status options from the shared helper')
  // The old divergent inline labels must be gone.
  for (const stale of ['Коммерческая', 'Земельный участок', 'Активный', 'Зарезервирован']) {
    assert.ok(!FORM.includes(stale), `edit form must not hard-code the divergent label "${stale}"`)
  }
  // Room/bathroom field labels aligned with the create modal + display ("Комнат"/"Санузлов", not "Спальни"/"Санузлы").
  assert.ok(/label="Комнат"/.test(FORM) && !/label="Спальни"/.test(FORM), 'rooms label aligned to "Комнат"')
})

test('create modal uses the same shared status-options source (no inline drift like "Занята")', () => {
  assert.ok(/propertyStatusOptions\(category === 'rent'\)/.test(MODAL), 'create modal maps the shared status options')
  assert.ok(!/'Занята'/.test(MODAL), 'the old inline "Занята" (vs display "Занято") drift is gone')
})
