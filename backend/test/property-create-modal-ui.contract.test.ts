import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// CreateProperty modal UI contract tests
// (PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1)
//
// Owner found in browser smoke что «Добавить жильё» modal был визуально
// несогласован с остальной Comisio 2.0 modal-системой: оверсайз шрифты,
// 48px inputs, raw Tailwind slate-палитра, кастомный 880px shellStyle.
//
// Fix: внутренняя форма переведена на scoped `.pcm-*` namespace в
// `frontend/src/features/properties/properties.css`, типографика и spacing
// выровнены под `.dm-*` / `.cm-*` (тот же rhythm что CreateDealModal).
//
// Эти source-scan тесты pin-ят invariants чтобы регрессия не вернулась.
// Никаких runtime / DB / network / browser / API / Prisma / auth / Telegram /
// EU gateway / зависимостей не трогается.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

const MODAL_SRC = readFrontend('src/features/properties/components/CreatePropertyModal.tsx')
const PROPERTIES_CSS = readFrontend('src/features/properties/properties.css')
const PHOTO_UPLOAD_SRC = readFrontend('src/features/properties/components/PhotoUpload.tsx')
const PROPERTY_FORM_SRC = readFrontend('src/features/properties/components/PropertyForm.tsx')

// ── A. CreatePropertyModal structure (Comisio 2.0 invariants) ──────────────

test('CreatePropertyModal: всё ещё использует ModalShell (не raw cm-overlay)', () => {
  assert.ok(
    /import\s+\{[^}]*\bModalShell\b[^}]*\}\s+from\s+['"]@\/components\/comisio['"]/.test(MODAL_SRC),
    'CreatePropertyModal должен импортировать ModalShell из @/components/comisio',
  )
  assert.ok(
    /<ModalShell\b/.test(MODAL_SRC),
    'CreatePropertyModal должен рендерить <ModalShell>',
  )
  // No raw cm-overlay or custom portal — ModalShell owns the shell.
  assert.ok(
    !/cm-overlay/.test(MODAL_SRC),
    'CreatePropertyModal не должен использовать raw .cm-overlay (ModalShell владеет оверлеем)',
  )
})

test('CreatePropertyModal: всё ещё рендерит PhotoUpload (BL-164/BL-165 flow preserved)', () => {
  assert.ok(
    /import\s+\{[^}]*\bPhotoUpload\b[^}]*\}/.test(MODAL_SRC),
    'CreatePropertyModal должен импортировать PhotoUpload',
  )
  assert.ok(
    /<PhotoUpload\b/.test(MODAL_SRC),
    'CreatePropertyModal должен рендерить <PhotoUpload>',
  )
})

test('CreatePropertyModal: submit payload preserved (propertiesApi.create + photos mapping)', () => {
  // Защита submit-контракта чтобы visual-polish случайно не сломал API shape.
  assert.ok(
    /propertiesApi\.create\(/.test(MODAL_SRC),
    'CreatePropertyModal должен вызывать propertiesApi.create',
  )
  assert.ok(
    /photos:\s*photos\.map\(\(photo\)\s*=>\s*\(\{\s*storagePath:\s*photo\.storagePath,\s*publicUrl:\s*photo\.publicUrl\s*\}\)\)/.test(MODAL_SRC),
    'CreatePropertyModal должен сохранять photos mapping { storagePath, publicUrl } в submit payload',
  )
  assert.ok(
    /listingCategory:\s*category/.test(MODAL_SRC),
    'CreatePropertyModal должен передавать listingCategory в payload',
  )
})

test('CreatePropertyModal: не импортирует backend api/axios напрямую (только propertiesApi facade)', () => {
  // Гарантия что модалка не делает прямых HTTP-вызовов — только через
  // propertiesApi (включая uploaded photos data URL pattern BL-164).
  assert.ok(
    !/import\s+\{[^}]*\bapi\b[^}]*\}\s+from\s+['"]@\/api\/axios['"]/.test(MODAL_SRC),
    'CreatePropertyModal не должен импортировать `api` из @/api/axios напрямую',
  )
  assert.ok(
    /import\s+\{\s*propertiesApi\s*\}\s+from\s+['"]@\/api\/properties['"]/.test(MODAL_SRC),
    'CreatePropertyModal должен использовать propertiesApi facade',
  )
})

test('CreatePropertyModal: не содержит native dialogs (window.confirm/prompt/alert)', () => {
  // Frontend architecture invariant — Comisio 2.0 modal-first.
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(MODAL_SRC),
    'CreatePropertyModal не должен использовать window.confirm/prompt/alert',
  )
  assert.ok(
    !/(^|[^.\w])confirm\s*\(/.test(MODAL_SRC.replace(/\/\/[^\n]*/g, '')),
    'CreatePropertyModal не должен использовать bare confirm()',
  )
})

test('CreatePropertyModal: no console.* leak (preserve clean log surface)', () => {
  // Stripped comments first to avoid matching documentation strings.
  const stripped = MODAL_SRC
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
    'CreatePropertyModal не должен содержать console.* вызовов',
  )
})

// ── B. Visual primitives switched to .pcm-* / .dm-* (Comisio 2.0 system) ───

test('CreatePropertyModal: использует .pcm-* namespace для form-полей (не raw Tailwind h-12/text-base)', () => {
  // Pin что новая namespace применена и oversized Tailwind sizes ушли.
  assert.ok(
    /className="pcm-section-title"/.test(MODAL_SRC),
    'CreatePropertyModal должен использовать .pcm-section-title (не raw text-lg font-extrabold)',
  )
  assert.ok(
    /className="pcm-field/.test(MODAL_SRC),
    'CreatePropertyModal должен оборачивать поля в .pcm-field',
  )
  assert.ok(
    /className="pcm-input"/.test(MODAL_SRC),
    'CreatePropertyModal должен использовать .pcm-input для text-input полей',
  )
  assert.ok(
    /className="pcm-select"/.test(MODAL_SRC),
    'CreatePropertyModal должен использовать .pcm-select для select-полей',
  )
  assert.ok(
    /className="pcm-textarea"/.test(MODAL_SRC),
    'CreatePropertyModal должен использовать .pcm-textarea для textarea',
  )
})

test('CreatePropertyModal: footer кнопки на .dm-btn primitives (не oversized h-12)', () => {
  // Pin что footer перенесён на shared .dm-btn (36px), а не raw h-12 (48px).
  assert.ok(
    /className="dm-btn dm-btn-ghost"/.test(MODAL_SRC),
    'CreatePropertyModal footer должен использовать .dm-btn .dm-btn-ghost для Отмена',
  )
  assert.ok(
    /className="dm-btn dm-btn-primary"/.test(MODAL_SRC),
    'CreatePropertyModal footer должен использовать .dm-btn .dm-btn-primary для Сохранить',
  )
  assert.ok(
    /className="dm-footer-right"/.test(MODAL_SRC),
    'CreatePropertyModal footer должен использовать .dm-footer-right helper',
  )
})

test('CreatePropertyModal: oversized raw Tailwind sizes отсутствуют', () => {
  // Strict guard: эти classes делали modal оверсайз. Не должны возвращаться.
  assert.ok(
    !/className="[^"]*\bh-12\b[^"]*"/.test(MODAL_SRC),
    'CreatePropertyModal больше не должен использовать h-12 (48px) — переход на pcm/dm primitives 38/36px',
  )
  assert.ok(
    !/className="[^"]*\btext-base font-semibold\b[^"]*"/.test(MODAL_SRC),
    'CreatePropertyModal больше не должен использовать text-base font-semibold для полей',
  )
  assert.ok(
    !/className="[^"]*\btext-lg font-extrabold\b[^"]*"/.test(MODAL_SRC),
    'CreatePropertyModal больше не должен использовать text-lg font-extrabold для section headers',
  )
  assert.ok(
    !/border-slate-200/.test(MODAL_SRC),
    'CreatePropertyModal не должен ссылаться на raw slate-200 border (используй var(--c-line-2))',
  )
  assert.ok(
    !/shellStyle=\{\{\s*maxWidth:\s*880\s*\}\}/.test(MODAL_SRC),
    'CreatePropertyModal не должен переопределять shellStyle maxWidth 880 — пусть ModalShell size token владеет шириной',
  )
})

test('CreatePropertyModal: error block использует .pcm-error (token-based rose-soft)', () => {
  assert.ok(
    /className="pcm-error"/.test(MODAL_SRC),
    'CreatePropertyModal error block должен использовать .pcm-error',
  )
  assert.ok(
    !/border-red-200/.test(MODAL_SRC),
    'CreatePropertyModal не должен использовать raw border-red-200 для error block',
  )
})

// ── C. properties.css — .pcm-* namespace presence + responsive rules ───────

test('properties.css: .pcm-section-title определён с Comisio 2.0 typography (10.5px uppercase)', () => {
  assert.ok(
    /\.pcm-section-title\s*\{[^}]*font-size:\s*10\.5px[^}]*\}/.test(PROPERTIES_CSS),
    '.pcm-section-title должен иметь font-size: 10.5px (соответствует .dm-section-title rhythm)',
  )
  assert.ok(
    /\.pcm-section-title\s*\{[^}]*text-transform:\s*uppercase[^}]*\}/.test(PROPERTIES_CSS),
    '.pcm-section-title должен быть uppercase',
  )
})

test('properties.css: .pcm-input высота 38px (не 48px), радиус 9px (matches .dm-input)', () => {
  // Ловит regression если кто-то увеличит размер input back в oversized 48px.
  assert.ok(
    /\.pcm-input,\s*\.pcm-select,\s*\.pcm-textarea\s*\{[^}]*height:\s*38px/.test(PROPERTIES_CSS) ||
    /\.pcm-input[\s\S]{0,300}height:\s*38px/.test(PROPERTIES_CSS),
    '.pcm-input должен иметь height: 38px',
  )
  assert.ok(
    /\.pcm-input[\s\S]{0,300}border-radius:\s*9px/.test(PROPERTIES_CSS),
    '.pcm-input должен иметь border-radius: 9px (Comisio 2.0 input radius)',
  )
})

test('properties.css: .pcm-grid-2 коллапсится в 1-col на <= 540px (mobile rhythm)', () => {
  // Это критичный responsive invariant — без него модал на 390/430 px
  // показывает 2 column inputs что cramps.
  assert.ok(
    /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]{0,200}\.pcm-grid-2\s*\{\s*grid-template-columns:\s*1fr\s*;?\s*\}/.test(PROPERTIES_CSS),
    '.pcm-grid-2 должен коллапсироваться в 1-col на @media (max-width: 540px)',
  )
})

test('properties.css: focus-ring использует токен --c-accent-soft (не raw blue ring)', () => {
  assert.ok(
    /\.pcm-input:focus[\s\S]{0,200}var\(--c-accent-soft\)/.test(PROPERTIES_CSS),
    '.pcm-input:focus должен использовать var(--c-accent-soft) для ring',
  )
})

test('properties.css: .pcm-* namespace не содержит хардкод hex blue (#2D5BFF)', () => {
  // Comisio 2.0 token discipline — colors only через CSS vars.
  const pcmBlock = PROPERTIES_CSS.match(/\/\* ═{2,}[\s\S]*?CREATE PROPERTY MODAL[\s\S]*?\*\/[\s\S]*$/)?.[0] ?? ''
  assert.ok(pcmBlock.length > 0, 'pcm-* CSS block должен присутствовать в properties.css')
  assert.ok(
    !/#2D5BFF/i.test(pcmBlock),
    'pcm-* namespace не должен содержать хардкод #2D5BFF (используй var(--c-accent))',
  )
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(pcmBlock),
    'pcm-* namespace не должен содержать Tailwind blue классы',
  )
})

// ── D. Don't-touch invariants (BL-164/BL-165/PhotoUpload contract) ─────────

test('PhotoUpload.tsx: FileReader data URL fix остался intact (BL-164 preserved)', () => {
  // Защита что этот polish случайно не откатил BL-164 fix.
  assert.ok(
    /readAsDataURL/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен использовать FileReader.readAsDataURL (BL-164 PROPERTY-PHOTO-UPLOAD-404-FIX-1)',
  )
  assert.ok(
    !/['"]\/properties\/upload['"]/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload не должен ссылаться на /properties/upload route',
  )
})

test('PhotoUpload.tsx: existing MIME + size validation preserved', () => {
  assert.ok(
    /ALLOWED_TYPES[\s\S]{0,200}image\/jpeg[\s\S]{0,100}image\/png[\s\S]{0,100}image\/webp/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить MIME whitelist',
  )
  assert.ok(
    /maxSizeMb\s*\*\s*1024\s*\*\s*1024/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить size guard',
  )
})

test('PropertyForm.tsx: props контракт не тронут (используется на PropertyEdit/New, отдельных от modal)', () => {
  // CreatePropertyModal-polish не должен случайно изменить PropertyForm.
  assert.ok(
    /onSubmit:\s*\(data:\s*FormInput,\s*photos:\s*UploadedPhoto\[\]\)\s*=>\s*Promise<void>/.test(PROPERTY_FORM_SRC),
    'PropertyForm onSubmit prop signature не должен меняться',
  )
})
