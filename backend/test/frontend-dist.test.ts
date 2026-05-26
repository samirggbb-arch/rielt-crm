import assert from 'node:assert/strict'
import { test } from 'node:test'
import path from 'path'
import os from 'os'
import fs from 'fs'
import { resolveFrontendDistPath } from '../src/utils/frontend-dist'

// ── helpers ───────────────────────────────────────────────────────────────────

function makeFakeIndex(dir: string) {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html></html>')
  return dir
}

// ── 1. Layout: dist/src/app.js  (__dirname = /app/backend/dist/src) ──────────

test('resolveFrontendDistPath — dist/src layout — finds frontend/dist three levels up', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))

  // Simulate: /tmp/xxx/backend/dist/src/app.js
  //           /tmp/xxx/frontend/dist/index.html
  const fakeDirname = path.join(tmp, 'backend', 'dist', 'src')
  const frontendDist = path.join(tmp, 'frontend', 'dist')
  makeFakeIndex(frontendDist)

  const result = resolveFrontendDistPath(fakeDirname)

  assert.equal(result.found, true)
  assert.equal(result.distPath, frontendDist)
  assert.equal(result.indexPath, path.join(frontendDist, 'index.html'))
  assert.match(result.source, /frontend\/dist/)
})

// ── 2. Layout: dist/app.js  (__dirname = /app/backend/dist) ──────────────────

test('resolveFrontendDistPath — dist/ layout — finds frontend/dist two levels up', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))

  // Simulate: /tmp/xxx/backend/dist/app.js
  //           /tmp/xxx/frontend/dist/index.html
  const fakeDirname = path.join(tmp, 'backend', 'dist')
  const frontendDist = path.join(tmp, 'frontend', 'dist')
  makeFakeIndex(frontendDist)

  const result = resolveFrontendDistPath(fakeDirname)

  assert.equal(result.found, true)
  assert.equal(result.distPath, frontendDist)
  assert.match(result.source, /frontend\/dist/)
})

// ── 3. ts-node dev layout  (__dirname = .../backend/src) ─────────────────────

test('resolveFrontendDistPath — ts-node dev layout — finds frontend/dist two levels up from src/', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))

  // Simulate: /tmp/xxx/backend/src/app.ts  (ts-node, __dirname = backend/src)
  //           /tmp/xxx/frontend/dist/index.html
  const fakeDirname = path.join(tmp, 'backend', 'src')
  const frontendDist = path.join(tmp, 'frontend', 'dist')
  makeFakeIndex(frontendDist)

  const result = resolveFrontendDistPath(fakeDirname)

  assert.equal(result.found, true)
  assert.equal(result.distPath, frontendDist)
})

// ── 4. No index.html anywhere ─────────────────────────────────────────────────

test('resolveFrontendDistPath — no index.html anywhere — returns found:false with candidates listed', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))

  const fakeDirname = path.join(tmp, 'backend', 'dist', 'src')

  // Pass tmp as cwd so step-3 cwd candidates don't pick up the real project's frontend/dist
  const result = resolveFrontendDistPath(fakeDirname, tmp)

  assert.equal(result.found, false)
  assert.equal(result.source, 'not found')
  assert.ok(result.checkedCandidates.length > 0, 'should list checked candidates')
})

// ── 5. FRONTEND_DIST_PATH env override ───────────────────────────────────────

test('resolveFrontendDistPath — FRONTEND_DIST_PATH env set and valid — uses env path', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'))
  t.after(() => {
    delete process.env.FRONTEND_DIST_PATH
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  const envDist = path.join(tmp, 'custom-dist')
  makeFakeIndex(envDist)
  process.env.FRONTEND_DIST_PATH = envDist

  const result = resolveFrontendDistPath('/some/irrelevant/__dirname')

  assert.equal(result.found, true)
  assert.equal(result.distPath, envDist)
  assert.equal(result.source, 'FRONTEND_DIST_PATH env')
})

test('resolveFrontendDistPath — FRONTEND_DIST_PATH set but path has no index.html — falls through to candidates', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'))
  t.after(() => {
    delete process.env.FRONTEND_DIST_PATH
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  process.env.FRONTEND_DIST_PATH = path.join(tmp, 'nonexistent')

  // Also put a real frontend/dist so fallback succeeds
  const fakeDirname = path.join(tmp, 'backend', 'dist', 'src')
  const frontendDist = path.join(tmp, 'frontend', 'dist')
  makeFakeIndex(frontendDist)

  const result = resolveFrontendDistPath(fakeDirname)

  assert.equal(result.found, true)
  assert.notEqual(result.source, 'FRONTEND_DIST_PATH env')
})

// ── 6. SPA fallback route regex ───────────────────────────────────────────────

test('SPA fallback regex — matches /app/* and /tg/* — does not match /api/*', () => {
  const regex = /^(?!\/api).*/
  assert.equal(regex.test('/tg/auth'), true)
  assert.equal(regex.test('/tg/dashboard'), true)
  assert.equal(regex.test('/app/dashboard'), true)
  assert.equal(regex.test('/app/integrations'), true)
  assert.equal(regex.test('/'), true)
  assert.equal(regex.test('/api/health'), false)
  assert.equal(regex.test('/api/clients'), false)
  assert.equal(regex.test('/api/auth/login'), false)
})
