import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks mobile UI contract tests (TASKS-MOBILE-CHECKBOX-FIX-1)
//
// Owner mobile/browser smoke: task checkbox/cards squeeze в вертикальные
// прямоугольники на phone, и overdue cards выглядят cramped на 390/430px.
//
// Fix: добавлены invariant guards (min-width / min-height / aspect-ratio) на
// .tk-check и .tk-act-btn (square invariant защищён CSS-уровнем), checkbox
// bumped 24×24 → 32×32 на mobile (matches .tk-act-btn 36×36 rhythm), новый
// @media (max-width: 430px) block для narrow phone (iPhone SE-class) с
// tighter rhythm. JSX (TasksPage.tsx) не тронут — поведение байт-в-байт.
//
// Эти source-scan тесты pin-ят invariants. Никаких runtime / DB / network /
// browser / API / Prisma / auth / Telegram / EU gateway / dependency
// изменений.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

const TASKS_CSS = readFrontend('src/features/tasks/tasks.css')
const TASKS_PAGE_SRC = readFrontend('src/features/tasks/pages/TasksPage.tsx')
const TASK_QV_SRC = readFrontend('src/features/tasks/components/TaskQuickView.tsx')

// ── A. Square invariant — .tk-check / .tk-act-btn never become rectangles ──

test('tasks.css: .tk-check имеет square invariant (min-width + min-height + aspect-ratio + flex-shrink: 0)', () => {
  const block = TASKS_CSS.match(/\.tk-check\s*\{[^}]+\}/)?.[0] ?? ''
  assert.ok(block.length > 0, '.tk-check declaration должен присутствовать')
  assert.ok(/width:\s*24px/.test(block), '.tk-check должен иметь base width 24px')
  assert.ok(/height:\s*24px/.test(block), '.tk-check должен иметь base height 24px')
  assert.ok(/min-width:\s*24px/.test(block), '.tk-check должен иметь min-width: 24px (square invariant guard)')
  assert.ok(/min-height:\s*24px/.test(block), '.tk-check должен иметь min-height: 24px (square invariant guard)')
  assert.ok(/aspect-ratio:\s*1\s*\/\s*1/.test(block), '.tk-check должен иметь aspect-ratio: 1 / 1 (square invariant)')
  assert.ok(/flex-shrink:\s*0/.test(block), '.tk-check должен иметь flex-shrink: 0 (не сжимается)')
})

test('tasks.css: .tk-act-btn имеет square invariant (min-width + min-height + aspect-ratio + flex-shrink: 0)', () => {
  const block = TASKS_CSS.match(/\.tk-act-btn\s*\{[^}]+\}/)?.[0] ?? ''
  assert.ok(block.length > 0, '.tk-act-btn declaration должен присутствовать')
  assert.ok(/width:\s*26px/.test(block), '.tk-act-btn должен иметь base width 26px')
  assert.ok(/height:\s*26px/.test(block), '.tk-act-btn должен иметь base height 26px')
  assert.ok(/min-width:\s*26px/.test(block), '.tk-act-btn должен иметь min-width: 26px (square invariant guard)')
  assert.ok(/min-height:\s*26px/.test(block), '.tk-act-btn должен иметь min-height: 26px (square invariant guard)')
  assert.ok(/aspect-ratio:\s*1\s*\/\s*1/.test(block), '.tk-act-btn должен иметь aspect-ratio: 1 / 1 (square invariant)')
  assert.ok(/flex-shrink:\s*0/.test(block), '.tk-act-btn должен иметь flex-shrink: 0')
})

// ── B. Card content: min-width: 0 (text truncation works) ──────────────────

test('tasks.css: .tk-body имеет min-width: 0 (text truncation работает в flex children)', () => {
  // Без min-width: 0 flex children отказываются shrink меньше intrinsic min-content,
  // и tk-title с длинными словами выталкивает actions / создаёт horizontal overflow.
  assert.ok(
    /\.tk-body\s*\{[\s\S]{0,200}min-width:\s*0/.test(TASKS_CSS),
    '.tk-body должен иметь min-width: 0',
  )
  assert.ok(
    /\.tk-body\s*\{[\s\S]{0,200}flex:\s*1/.test(TASKS_CSS),
    '.tk-body должен иметь flex: 1 (занимает оставшееся пространство)',
  )
})

test('tasks.css: .tk-title имеет line-clamp + min-width: 0 (защита от overflow)', () => {
  assert.ok(
    /\.tk-title\s*\{[\s\S]{0,300}-webkit-line-clamp:\s*2/.test(TASKS_CSS),
    '.tk-title должен использовать -webkit-line-clamp: 2',
  )
  assert.ok(
    /\.tk-title\s*\{[\s\S]{0,300}min-width:\s*0/.test(TASKS_CSS),
    '.tk-title должен иметь min-width: 0',
  )
  assert.ok(
    /\.tk-title\s*\{[\s\S]{0,300}word-break:\s*break-word/.test(TASKS_CSS),
    '.tk-title должен иметь word-break: break-word (длинные слова не overflow)',
  )
})

// ── C. Mobile (@media ≤ 639px) — checkbox bumped + actions stay 36×36 ──────

test('tasks.css: mobile @media bump-ит .tk-check 24 → 32 + SVG 14 → 16', () => {
  // Pin что mobile checkbox теперь visually balanced с .tk-act-btn 36×36.
  const mobileBlock = TASKS_CSS.match(/@media\s*\(max-width:\s*639px\)\s*\{[\s\S]+?\n\}/)?.[0] ?? ''
  assert.ok(mobileBlock.length > 0, 'mobile @media (max-width: 639px) block должен присутствовать')
  assert.ok(
    /\.tk-check\s*\{[\s\S]{0,400}width:\s*32px[\s\S]{0,200}height:\s*32px/.test(mobileBlock),
    '.tk-check mobile должен быть 32×32',
  )
  assert.ok(
    /\.tk-check\s*\{[\s\S]{0,400}min-width:\s*32px[\s\S]{0,200}min-height:\s*32px/.test(mobileBlock),
    '.tk-check mobile должен иметь min-width/min-height 32',
  )
  assert.ok(
    /\.tk-check\s+svg\s*\{\s*width:\s*16px;\s*height:\s*16px/.test(mobileBlock),
    '.tk-check svg mobile должен быть 16×16',
  )
})

test('tasks.css: mobile @media сохраняет .tk-act-btn 36×36 + min-width/min-height (MOBILE-FIX-1A не регрессировал)', () => {
  const mobileBlock = TASKS_CSS.match(/@media\s*\(max-width:\s*639px\)\s*\{[\s\S]+?\n\}/)?.[0] ?? ''
  assert.ok(
    /\.tk-act-btn\s*\{[\s\S]{0,400}width:\s*36px[\s\S]{0,200}height:\s*36px/.test(mobileBlock),
    '.tk-act-btn mobile должен быть 36×36 (MOBILE-FIX-1A WCAG 2.5.5)',
  )
  assert.ok(
    /\.tk-act-btn\s*\{[\s\S]{0,400}min-width:\s*36px[\s\S]{0,200}min-height:\s*36px/.test(mobileBlock),
    '.tk-act-btn mobile должен иметь min-width/min-height 36',
  )
})

test('tasks.css: mobile @media даёт overdue stripe headroom (padding-left 15px)', () => {
  const mobileBlock = TASKS_CSS.match(/@media\s*\(max-width:\s*639px\)\s*\{[\s\S]+?\n\}/)?.[0] ?? ''
  assert.ok(
    /\.tk-row\.tk-row-overdue\s*\{\s*padding-left:\s*15px/.test(mobileBlock),
    '.tk-row.tk-row-overdue mobile должен иметь padding-left: 15px (room для 3px rose stripe)',
  )
})

// ── D. Narrow phone (@media ≤ 430px) — tighter rhythm ──────────────────────

test('tasks.css: narrow-phone @media (max-width: 430px) block присутствует', () => {
  assert.ok(
    /@media\s*\(max-width:\s*430px\)\s*\{[\s\S]+?\n\}/.test(TASKS_CSS),
    'tasks.css должен содержать @media (max-width: 430px) block для iPhone SE-class устройств',
  )
})

test('tasks.css: narrow-phone @media tightens .tk-row gap + padding', () => {
  const narrowBlock = TASKS_CSS.match(/@media\s*\(max-width:\s*430px\)\s*\{[\s\S]+?\n\}/)?.[0] ?? ''
  assert.ok(narrowBlock.length > 0)
  assert.ok(
    /\.tk-row\s*\{[\s\S]{0,200}padding:\s*10px\s+10px/.test(narrowBlock),
    '.tk-row narrow должен иметь padding: 10px 10px',
  )
  assert.ok(
    /\.tk-row\s*\{[\s\S]{0,200}gap:\s*8px/.test(narrowBlock),
    '.tk-row narrow должен иметь gap: 8px',
  )
})

test('tasks.css: narrow-phone @media tightens .tk-actions gap (≤ 4px)', () => {
  const narrowBlock = TASKS_CSS.match(/@media\s*\(max-width:\s*430px\)\s*\{[\s\S]+?\n\}/)?.[0] ?? ''
  assert.ok(
    /\.tk-actions\s*\{\s*gap:\s*(?:[0-3]|2)px/.test(narrowBlock),
    '.tk-actions narrow должен иметь gap ≤ 4px (preserve action cluster без overflow)',
  )
})

// ── E. JSX behavior preserved (TasksPage.tsx + TaskQuickView) ──────────────

test('TasksPage.tsx: TaskRow всё ещё имеет click → onOpen?.(task) на article-уровне', () => {
  assert.ok(
    /onClick=\{\(\)\s*=>\s*onOpen\?\.\(\s*task\s*\)\s*\}/.test(TASKS_PAGE_SRC),
    'TaskRow <article> должен сохранить onClick={() => onOpen?.(task)} — открывает TaskQuickView',
  )
})

test('TasksPage.tsx: .tk-check button сохраняет stopPropagation + onStatus toggle', () => {
  // Pin что click на checkbox НЕ открывает QuickView и НЕ ломает status flow.
  assert.ok(
    /onClick=\{\(e\)\s*=>\s*\{\s*e\.stopPropagation\(\)[\s\S]{0,200}onStatus\(\s*task\.id,\s*isDone\s*\?\s*'open'\s*:\s*'done'\s*\)/.test(TASKS_PAGE_SRC),
    '.tk-check onClick должен делать e.stopPropagation() + onStatus(task.id, isDone ? open : done)',
  )
})

test('TasksPage.tsx: .tk-act-btn (edit + delete) сохраняют stopPropagation', () => {
  // Без stopPropagation клик на action button открывал бы и QuickView, и
  // action — двойная invocation. Pin защищает паттерн.
  const clickCount = (TASKS_PAGE_SRC.match(/e\.stopPropagation\(\)/g) || []).length
  assert.ok(clickCount >= 3, `TaskRow должен иметь >= 3 e.stopPropagation() на дочерних buttons (got ${clickCount})`)
  assert.ok(
    /onDelete\(task\.id\)[\s\S]{0,400}tk-act-btn\s+danger/.test(TASKS_PAGE_SRC),
    'delete .tk-act-btn должен вызывать onDelete(task.id) (открывает ConfirmDialog)',
  )
})

test('TasksPage.tsx: ConfirmDialog для destructive task delete сохранён', () => {
  // CONFIRM-DIALOG-ADOPTION-1 invariant: no native confirm для delete.
  assert.ok(
    /<ConfirmDialog[\s\S]{0,800}tone=["']danger["'][\s\S]{0,800}confirmDeleteTask/.test(TASKS_PAGE_SRC),
    'TasksPage должен использовать <ConfirmDialog tone="danger" onConfirm={confirmDeleteTask}>',
  )
  assert.ok(
    /pendingDeleteId\s*!==\s*null/.test(TASKS_PAGE_SRC),
    'ConfirmDialog open должен быть gated на pendingDeleteId !== null',
  )
})

test('TasksPage.tsx + TaskQuickView.tsx: TaskQuickView ref preserved (card click → setQuickViewTask)', () => {
  assert.ok(
    /<TaskQuickView[\s\S]{0,600}task=\{quickViewTask\}/.test(TASKS_PAGE_SRC),
    'TasksPage должен рендерить <TaskQuickView task={quickViewTask}>',
  )
  assert.ok(
    /onOpen=\{setQuickViewTask\}/.test(TASKS_PAGE_SRC),
    'TaskRow получает onOpen={setQuickViewTask}',
  )
  // TaskQuickView component file должен существовать с экспортом — file already
  // read above, sanity-check shape.
  assert.ok(
    TASK_QV_SRC.length > 100,
    'TaskQuickView component file должен существовать и иметь содержимое',
  )
})

// ── F. Discipline — no native dialogs / console / dependencies ─────────────

test('TasksPage.tsx: нет native dialogs (window.confirm/prompt/alert)', () => {
  const stripped = TASKS_PAGE_SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
    'TasksPage не должен использовать window.confirm/prompt/alert',
  )
  assert.ok(
    !/(?:^|[^.\w])confirm\s*\([^)]*\)/.test(stripped.replace(/confirmDeleteTask|confirmLabel|onConfirm|confirmReject|ConfirmDialog|setPendingDeleteId\([^)]*\)/g, '')),
    'TasksPage не должен использовать bare confirm()',
  )
})

test('TasksPage.tsx: нет console.* leak', () => {
  const stripped = TASKS_PAGE_SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
    'TasksPage не должен содержать console.* вызовов',
  )
})

// ── G. No hardcoded brand hex в touched CSS namespace ──────────────────────

test('tasks.css: .tk-* namespace не содержит хардкод #2D5BFF / Tailwind blue', () => {
  // Token discipline — colors через CSS vars (var(--c-accent) и т.д.).
  assert.ok(!/#2D5BFF/i.test(TASKS_CSS), 'tasks.css не должен содержать #2D5BFF')
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(TASKS_CSS),
    'tasks.css не должен содержать Tailwind blue классы',
  )
})
