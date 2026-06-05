import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Property photo save contract tests (PROPERTY-PHOTO-SAVE-500-FIX-1)
//
// After PROPERTY-PHOTO-UPLOAD-404-FIX-1 closed the upload 404, owner re-smoke
// нашёл second problem: save property с selected photo показывал
// "Внутренняя ошибка сервера" (HTTP 500).
//
// Root cause:
//   - Frontend PhotoUpload converts file → base64 data URL (~1.33MB per 1MB raw)
//   - Property submit body содержит {address, ..., photos: [{storagePath:
//     dataUrl, publicUrl: dataUrl}, ...]}
//   - Express был configured `express.json({ limit: '2mb' })` (app.ts)
//   - Single 2MB raw file → ~2.67MB data URL → body > 2mb
//   - Express throws PayloadTooLargeError → global error handler catches →
//     returns 500 "Внутренняя ошибка сервера" (generic)
//
// Fix (minimal): bump express.json limit от '2mb' до '10mb'. Accommodates
// realistic property submit с 3-5 photos (~5-8MB body после base64 inflation).
//
// Prisma `PropertyPhoto.url` уже plain String (Postgres TEXT, нет length cap)
// — DB side fine. `parsePhotos` validator принимает любые strings — validator
// side fine. Только body parsing limit был bottleneck.
//
// Future: PROPERTY-PHOTO-STORAGE-BACKEND-1 (Supabase Storage / S3) убирает
// этот constraint полностью — CDN URLs вместо inline data URLs.
//
// This contract test pins:
//   1. express.json body limit ≥ 5mb (accommodates data URLs after base64 inflation)
//   2. PropertyPhoto.url Prisma column is plain String (no length cap)
//   3. parsePhotos validator не отбрасывает data URL strings
//   4. Global error handler still generic 500 (no stack leak even в save 500 path)
//   5. Frontend MAX_MB stays bounded so server limit isn't trivially busted
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

const APP_SRC = readBackend('src/app.ts')
const VALIDATOR_SRC = readBackend('src/validators/properties.validator.ts')
const SCHEMA_SRC = readBackend('prisma/schema.prisma')
const PHOTO_UPLOAD_SRC = readFrontend('src/features/properties/components/PhotoUpload.tsx')

// ── A. Express body limit ───────────────────────────────────────────────────

test('app.ts express.json body limit accommodates data-URL photo payloads (>=5mb)', () => {
  // Bumped from '2mb' to '10mb' to fix PROPERTY-PHOTO-SAVE-500-FIX-1. Pin
  // что limit не вернётся ниже 5mb (что было бы недостаточно для realistic
  // property submit с фото).
  const match = APP_SRC.match(/app\.use\(\s*express\.json\(\s*\{\s*limit\s*:\s*['"](\d+)mb['"]\s*\}\s*\)\s*\)/)
  assert.ok(
    match,
    'app.ts должен иметь express.json({ limit: "<N>mb" }) statement',
  )
  const mb = parseInt(match![1], 10)
  assert.ok(
    mb >= 5,
    `express.json body limit должен быть ≥ 5mb для data-URL photo payloads; current ${mb}mb. ` +
      'Если требуется снизить — нужен переход на Supabase Storage / S3 ' +
      '(PROPERTY-PHOTO-STORAGE-BACKEND-1).',
  )
})

test('app.ts: documented rationale for body limit choice (предотвращает silent revert)', () => {
  // Inline comment block в app.ts документирует размерные расчёты + ссылку
  // на PROPERTY-PHOTO-SAVE-500-FIX-1. Защищает от случайного снижения limit
  // без понимания почему.
  assert.ok(
    /PROPERTY-PHOTO-SAVE-500-FIX-1|data-URL|base64|PhotoUpload/.test(APP_SRC),
    'app.ts должен содержать inline comment объясняющий выбор body limit (для data URL photo payloads)',
  )
})

// ── B. Prisma column accepts data URLs ──────────────────────────────────────

test('Prisma PropertyPhoto.url field is plain String (no length cap — accepts data URLs)', () => {
  const modelBlock = SCHEMA_SRC.match(/model\s+PropertyPhoto\s*\{[\s\S]*?\n\}/)
  assert.ok(modelBlock, 'Prisma PropertyPhoto model должен существовать')
  const block = modelBlock![0]
  // url field declared as `String` — Postgres maps это в TEXT (no length limit)
  assert.ok(
    /\n\s*url\s+String\s*\n/.test(block) || /\n\s*url\s+String\s+/.test(block),
    'PropertyPhoto.url должно быть plain String (no @db.VarChar cap; accommodates data URL strings)',
  )
  // Verify нет @db.VarChar(N) ограничения которое могло бы reject большие data URLs
  assert.ok(
    !/url\s+String[^\n]*@db\.VarChar/.test(block),
    'PropertyPhoto.url не должно быть constrained @db.VarChar(N) — data URLs могут быть мегабайтного размера',
  )
})

// ── C. parsePhotos validator не отбрасывает data URLs ───────────────────────

test('parsePhotos validator принимает data URL strings (не strict URL parsing)', () => {
  // parsePhotos должен принимать любые строки в storagePath/publicUrl — без
  // URL pattern validation. Data URLs (data:image/jpeg;base64,...) — valid
  // строки и должны pass through.
  const fnMatch = VALIDATOR_SRC.match(/function\s+parsePhotos\s*\([^)]*\)\s*:\s*PhotoInput\[\][\s\S]*?\n\}/)
  assert.ok(fnMatch, 'parsePhotos helper должен существовать')
  const fnSrc = fnMatch![0]
  // Должен использовать typeof p['storagePath'] === 'string' (accepts any string)
  assert.ok(
    /typeof\s+p\[['"]storagePath['"]\]\s*===\s*['"]string['"]/.test(fnSrc),
    'parsePhotos должен принимать storagePath любой string (включая data URLs)',
  )
  // НЕ должен иметь URL regex или http(s):// pattern check который бы reject data: URIs
  assert.ok(
    !/\bhttps?:\/\//.test(fnSrc),
    'parsePhotos не должен иметь http(s):// pattern check — это бы reject data: URIs',
  )
  assert.ok(
    !/new\s+URL\(/.test(fnSrc),
    'parsePhotos не должен использовать new URL() конструктор (некоторые runtime могут reject data URIs или throw)',
  )
})

test('parsePhotos: фильтрация только по непустому storagePath (не по URL формату)', () => {
  // Подтверждаем что photos с storagePath="data:..." пропускаются (single
  // регулярный truthy check), не filtered out по format.
  const fnMatch = VALIDATOR_SRC.match(/function\s+parsePhotos\s*\([^)]*\)\s*:\s*PhotoInput\[\][\s\S]*?\n\}/)
  const fnSrc = fnMatch![0]
  assert.ok(
    /\.filter\(\s*\([^)]*\)\s*=>\s*p\.storagePath\s*\)/.test(fnSrc),
    'parsePhotos финальный filter должен быть `(p) => p.storagePath` (truthy check), не URL pattern',
  )
})

// ── D. Frontend safety bounds preserved ─────────────────────────────────────

test('frontend PhotoUpload.tsx: MAX_MB остается bounded для предотвращения trivial limit busting', () => {
  // После body limit bump до 10mb, frontend MAX_MB должен оставаться bounded
  // чтобы single photo не мог в одиночку взорвать body limit. Realistic
  // calculation: 1 photo на 2MB → ~2.67MB data URL → fits в 10mb с 5+ photos
  // margin. Если кто-то bump-нет MAX_MB до 10, single photo data URL станет
  // ~13.3MB и save-with-photo сломается опять.
  const match = PHOTO_UPLOAD_SRC.match(/const\s+MAX_MB\s*=\s*(\d+)/)
  assert.ok(match, 'PhotoUpload.tsx должен иметь MAX_MB constant')
  const mb = parseInt(match![1], 10)
  assert.ok(
    mb >= 1 && mb <= 3,
    `MAX_MB должен быть 1-3 для safety: single 2MB file = ~2.67MB data URL fits в 10mb body limit с margin для 3-5 photos. Если MAX_MB > 3 — single photo может взорвать body limit. Current: ${mb}`,
  )
})

test('frontend PhotoUpload.tsx: MAX_PHOTOS bounded чтобы 20 photos × MAX_MB не выходило за reasonable usage', () => {
  // Theoretical max payload: 20 photos × 2MB = ~53MB после base64. Это уже
  // далеко за server limit 10mb. Practically owner-driven (UI shows
  // X/MAX_PHOTOS counter). Pin что MAX_PHOTOS не растёт безгранично.
  const match = PHOTO_UPLOAD_SRC.match(/const\s+MAX_PHOTOS\s*=\s*(\d+)/)
  assert.ok(match, 'PhotoUpload.tsx должен иметь MAX_PHOTOS constant')
  const max = parseInt(match![1], 10)
  assert.ok(
    max >= 1 && max <= 50,
    `MAX_PHOTOS должен быть в reasonable range (current ${max}). Future PROPERTY-PHOTO-STORAGE-BACKEND-1 позволит больше через CDN.`,
  )
})

// ── E. Global error handler still generic (no stack leak на этом save path) ─

test('global error handler возвращает generic 500 (не leak err.stack даже на large payload errors)', () => {
  // Even если в будущем body limit снова превышен — global error middleware
  // должен return generic "Внутренняя ошибка сервера" без stack/err.message
  // в client response. Pin что fix не leak stack accidentally.
  //
  // GLOBAL-ERROR-MIDDLEWARE-1 / BL-192 moved the inline catch-all from
  // app.ts into the named middleware
  // `backend/src/middleware/error.middleware.ts`. The semantic invariant
  // is unchanged — read the new file.
  const handler = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src', 'middleware', 'error.middleware.ts'),
    'utf8',
  )
  assert.ok(
    /['"]Внутренняя ошибка сервера['"]/.test(handler),
    'Global error middleware должен возвращать generic "Внутренняя ошибка сервера"',
  )
  const responseCalls = [...handler.matchAll(/(?:res\.(?:status\(\s*\d+\s*\)\.)?(?:json|send)|respondError|respondValidationError)\(([^)]*)\)/g)]
  for (const call of responseCalls) {
    const body = call[1]
    assert.ok(
      !/\bstack\b/.test(body),
      `Global error middleware не должен возвращать stack: ${body.slice(0, 200)}`,
    )
    assert.ok(
      !/err\.(message|name|stack)/.test(body),
      `Global error middleware не должен возвращать err.*: ${body.slice(0, 200)}`,
    )
  }
})
