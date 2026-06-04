import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Property photo upload contract tests (PROPERTY-PHOTO-UPLOAD-404-FIX-1)
//
// Owner found in real-browser smoke на staging: "Request failed with status
// code 404" при photo upload в PropertyForm/EditPage. Root cause:
//   - Frontend `PhotoUpload.tsx` called `POST /api/properties/upload`
//   - Backend `properties.routes.ts` НИКОГДА не имел такого route
//     (git log -S "properties/upload" backend/src returned 0 commits)
//
// Architecture insight (verified through INTERACTIVE-STAGING-SMOKE-1):
//   - PropertyPhoto.url field is plain String column в Prisma schema
//   - Avatar upload (User.avatarUrl) ALREADY stores base64 data URLs at-rest
//     (verified: staging response `avatarUrl: "data:image/jpeg;base64,/9j/..."`)
//   - Same data-URL-at-rest pattern works for property photos via mapPhoto
//
// Minimal fix (Option F): frontend reads file as data URL via FileReader,
// no backend route involved. Matches established avatar pattern.
//
// This contract test pins:
//   1. `properties.routes.ts` does NOT contain `/upload` route (prevents
//      accidental re-add of stale assumption by future agent)
//   2. PhotoUpload.tsx does NOT call axios on /properties/upload anymore
//   3. PhotoUpload.tsx uses FileReader.readAsDataURL pattern
//   4. Existing size/MIME validation preserved
//   5. Existing /:id/photos/:photoId DELETE route still exists (delete path
//      protected by BACKEND-TEST-GAPS-1 — not regressed)
//
// Future: PROPERTY-PHOTO-STORAGE-BACKEND-1 will migrate to Supabase Storage
// / S3 with real CDN URLs. When that lands — обнови этот тест.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

const ROUTES_SRC = readBackend('src/routes/properties.routes.ts')
const PHOTO_UPLOAD_SRC = readFrontend('src/features/properties/components/PhotoUpload.tsx')

// ── A. Backend route: no stale /upload route ────────────────────────────────

test('properties.routes.ts: no POST /upload route (architecture uses data URLs at-rest, not file storage backend)', () => {
  // Frontend ранее ожидал `POST /api/properties/upload` который never existed.
  // Pin: route не появляется случайно (future agent might re-add expecting
  // multer integration). Если PROPERTY-PHOTO-STORAGE-BACKEND-1 будет
  // implemented правильно — обнови этот тест.
  assert.ok(
    !/router\.\w+\(\s*['"]\/upload['"]/.test(ROUTES_SRC),
    'properties.routes.ts не должен содержать /upload route. Если добавляется storage backend — это отдельный block PROPERTY-PHOTO-STORAGE-BACKEND-1; update test там.',
  )
})

test('properties.routes.ts: DELETE /:id/photos/:photoId route preserved (BACKEND-TEST-GAPS-1 protected delete path)', () => {
  // Защита от случайного удаления существующего DELETE route когда мы
  // pin-им "no /upload". Photo delete contract уже covered
  // в backend-test-gaps.contract.test.ts.
  assert.ok(
    /router\.delete\(\s*['"]\/:id\/photos\/:photoId['"]/.test(ROUTES_SRC),
    'DELETE /:id/photos/:photoId route должен остаться (photo delete path)',
  )
})

// ── B. Frontend: no stale upload API call ───────────────────────────────────

test('frontend PhotoUpload.tsx: НЕ вызывает api.post на /properties/upload (route never existed → 404)', () => {
  // Pin что регрессия не вернётся. Если future agent восстановит axios upload
  // call без implemented backend route, ownership смокетинга найдёт это снова.
  assert.ok(
    !/api\.post\([^)]*['"]\/properties\/upload['"]/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx не должен вызывать api.post(\'/properties/upload\', ...) — route не существует в backend',
  )
  assert.ok(
    !/['"]\/properties\/upload['"]/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx не должен ссылаться на /properties/upload URL anywhere',
  )
})

test('frontend PhotoUpload.tsx: использует FileReader.readAsDataURL для conversion (matches avatar pattern)', () => {
  // Pin replacement pattern: данные-URL-at-rest через FileReader, не file
  // storage backend. Соответствует существующему avatar upload pattern.
  assert.ok(
    /readAsDataURL/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx должен использовать FileReader.readAsDataURL для конверсии (data URL pattern matches avatar)',
  )
  assert.ok(
    /FileReader/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx должен использовать FileReader API',
  )
})

test('frontend PhotoUpload.tsx: не импортирует api/axios (no backend network call в upload path)', () => {
  // Pin: после fix-а PhotoUpload не делает backend call в upload flow. Только
  // PropertyForm/EditPage submit call идёт на backend через api.put/post
  // (другой компонент, не этот).
  assert.ok(
    !/import\s+\{[^}]*\bapi\b[^}]*\}\s+from\s+['"]@\/api\/axios['"]/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx не должен импортировать api из @/api/axios — file conversion полностью client-side',
  )
})

// ── C. Existing validation preserved ────────────────────────────────────────

test('frontend PhotoUpload.tsx: existing MIME validation preserved (image/jpeg, image/png, image/webp)', () => {
  // Защита от случайной потери validation logic во время refactor.
  assert.ok(
    /ALLOWED_TYPES[\s\S]{0,150}?image\/jpeg[\s\S]{0,100}?image\/png[\s\S]{0,100}?image\/webp/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx должен сохранить MIME whitelist (jpeg/png/webp)',
  )
  assert.ok(
    /invalidType[\s\S]{0,200}?ALLOWED_TYPES\.includes/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx должен проверять MIME через ALLOWED_TYPES.includes',
  )
})

test('frontend PhotoUpload.tsx: existing size guard preserved (default 2 MB)', () => {
  const sizeCheck = PHOTO_UPLOAD_SRC.match(/const\s+MAX_MB\s*=\s*(\d+)/)
  assert.ok(sizeCheck, 'PhotoUpload.tsx должен иметь MAX_MB constant')
  const mb = parseInt(sizeCheck![1], 10)
  assert.ok(mb >= 1 && mb <= 5, `MAX_MB должен быть 1-5 (current ${mb}); защита от случайных огромных uploads`)
  assert.ok(
    /tooBig[\s\S]{0,200}?maxSizeMb\s*\*\s*1024\s*\*\s*1024/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload.tsx должен проверять file.size > maxSizeMb * 1024 * 1024',
  )
})

test('frontend PhotoUpload.tsx: maxPhotos cap preserved (default 20)', () => {
  const cap = PHOTO_UPLOAD_SRC.match(/const\s+MAX_PHOTOS\s*=\s*(\d+)/)
  assert.ok(cap, 'PhotoUpload.tsx должен иметь MAX_PHOTOS constant')
  const max = parseInt(cap![1], 10)
  assert.ok(max >= 1 && max <= 50, `MAX_PHOTOS должен быть в reasonable range (current ${max})`)
})
