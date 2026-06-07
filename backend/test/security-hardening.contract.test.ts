import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Security hardening contract tests (SECURITY-HARDENING-1A)
//
// Captures backend security posture after the audit in
// BACKEND-ARCHITECTURE-AUDIT-1 (Section 6 + 12) and the layer-level QA blocks
// (SETTINGS-CONTRACT-1, AVITO-INTEGRATION-QA-1, TELEGRAM-BACKEND-QA-1).
//
// Scope of 1A:
//   - Lock in the logger migration (F1 in Avito + Telegram, plus a newly
//     discovered analytics console.error). After 1A the entire backend runtime
//     tree must have 0 console.* calls — everything goes through utils/logger.
//   - Lock in cookie security (httpOnly + Secure tied to NODE_ENV + SameSite=strict),
//     JWT signing discipline (HS256 only, secret never inlined), CORS allowlist
//     contains no '*' wildcard, helmet + CSP are mounted.
//   - Pin known-deferred items so they cannot quietly regress and so the next
//     hardening block has a measurable starting point:
//       * APIKEY-HASH-AT-REST-1 (Prisma fallback plaintext key)
//       * AVITO-TOKEN-ENCRYPT-AT-REST-1 (Avito access/refresh tokens plaintext)
//       * AVITO-FEED-TOKEN-ROTATION-1 (feed_token leak = scraping)
//       * SECURITY-HARDENING-1B (CSP wildcard tightening + per-env list)
//
// Source-scan based; mirrors the pattern used in deploy-hardening / settings /
// avito / telegram-backend contract tests. No DB, no network, no mocks.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkTs(full, out)
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full)
  }
  return out
}

const RUNTIME_TREE_DIRS = ['src/routes', 'src/controllers', 'src/services', 'src/middleware']

// ── A. Logger discipline (no console.* in backend runtime) ──────────────────

test('backend runtime tree (routes + controllers + services + middleware): 0 console.* calls', () => {
  // After SECURITY-HARDENING-1A:
  //   - avito.controller.ts: console.error('[avito oauth callback]', err) → logger.error
  //   - telegram.controller.ts: 2× console.error → logger.error
  //   - analytics.controller.ts: console.error → logger.error
  // Everything that needs logging in runtime must go through utils/logger.
  const offenders: string[] = []
  for (const dir of RUNTIME_TREE_DIRS) {
    const files = walkTs(path.join(BACKEND_ROOT, dir))
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8')
      const hits = src.match(/console\.(log|error|warn|info|debug)\s*\(/g) ?? []
      if (hits.length) {
        offenders.push(`${path.relative(BACKEND_ROOT, file)}: ${hits.join(', ')}`)
      }
    }
  }
  assert.equal(
    offenders.length,
    0,
    `Backend runtime tree should contain 0 console.* calls — use utils/logger instead. Offenders:\n${offenders.join('\n')}`,
  )
})

test('logger.* / console.* lines never reference secret env names by interpolation', () => {
  // Defense-in-depth: even with logger discipline, ensure no log line
  // template-interpolates a secret env value or known secret identifier.
  const SECRET_IDENTIFIERS = [
    'TELEGRAM_BOT_TOKEN',
    'TELEGRAM_BOT_SECRET',
    'AVITO_CLIENT_SECRET',
    'AVITO_WEBHOOK_SECRET',
    'AI_GATEWAY_SHARED_SECRET',
    'ANTHROPIC_API_KEY',
    'JWT_SECRET',
    'DATABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SMTP_PASS',
  ]
  const offenders: string[] = []
  for (const dir of RUNTIME_TREE_DIRS.concat(['src/utils', 'src/config'])) {
    const dirPath = path.join(BACKEND_ROOT, dir)
    if (!fs.existsSync(dirPath)) continue
    const files = walkTs(dirPath)
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8')
      // Look for logger.*/console.* calls and check their arguments for secret refs
      const calls = [...src.matchAll(/(?:logger|console)\.\w+\s*\(([\s\S]*?)\)/g)]
      for (const call of calls) {
        const args = call[1]
        for (const secret of SECRET_IDENTIFIERS) {
          // Forbidden: `${process.env.SECRET}` или bare process.env.SECRET в args
          // (исключение: startup validation сообщение типа "JWT_SECRET is required"
          //  — это идентификатор-как-строка без значения; разрешено через
          //  exception ниже).
          const interpRe = new RegExp(`\\$\\{[^}]*process\\.env\\.${secret}[^}]*\\}|process\\.env\\.${secret}\\b`)
          if (interpRe.test(args)) {
            // Exception: startup validation messages that mention the env var name
            // as a literal string (e.g. "JWT_SECRET is required") are OK because
            // they don't include the value, just the identifier in plain text.
            const literalMentionOnly = new RegExp(`['"\`][^'"\`]*${secret}[^'"\`]*['"\`]`).test(args) &&
              !new RegExp(`\\$\\{[^}]*${secret}[^}]*\\}`).test(args) &&
              !new RegExp(`,\\s*process\\.env\\.${secret}\\b`).test(args)
            if (!literalMentionOnly) {
              offenders.push(`${path.relative(BACKEND_ROOT, file)}: ${secret} in ${call[0].slice(0, 120)}`)
            }
          }
        }
      }
    }
  }
  assert.equal(
    offenders.length,
    0,
    `No log call should interpolate a secret env value:\n${offenders.join('\n')}`,
  )
})

// ── B. Cookie / JWT security ────────────────────────────────────────────────

test('auth.controller.ts COOKIE_OPTS: httpOnly + sameSite=strict + secure tied to NODE_ENV', () => {
  const src = readBackend('src/controllers/auth.controller.ts')
  const cookieBlock = src.match(/const\s+COOKIE_OPTS\s*=\s*\{[\s\S]*?\}/)
  assert.ok(cookieBlock, 'COOKIE_OPTS должен быть defined в auth.controller.ts')
  const block = cookieBlock![0]
  assert.ok(/httpOnly\s*:\s*true/.test(block), 'COOKIE_OPTS.httpOnly должен быть true (защита от XSS чтения cookie)')
  assert.ok(
    /secure\s*:\s*process\.env\.NODE_ENV\s*===\s*['"]production['"]/.test(block),
    'COOKIE_OPTS.secure должен быть привязан к NODE_ENV === "production" (HTTPS-only в prod)',
  )
  assert.ok(
    /sameSite\s*:\s*['"]strict['"]/.test(block),
    'COOKIE_OPTS.sameSite должен быть "strict" (защита от CSRF cross-site requests)',
  )
})

test('utils/jwt.ts: HS256 algorithm + JWT_SECRET через getJwtSecret() (никогда не raw env access)', () => {
  const src = readBackend('src/utils/jwt.ts')
  // signToken использует HS256
  assert.ok(
    /algorithm\s*:\s*['"]HS256['"]/.test(src),
    'signToken должен использовать algorithm: "HS256"',
  )
  // verifyToken whitelist algorithms
  assert.ok(
    /algorithms\s*:\s*\[\s*['"]HS256['"]\s*\]/.test(src),
    'verifyToken должен whitelist algorithms: ["HS256"] (защита от алгоритм-confusion атаки)',
  )
  // getJwtSecret throws если env не задан
  assert.ok(
    /JWT_SECRET\s+is\s+required/i.test(src),
    'getJwtSecret должен throw если JWT_SECRET env не задан (fail-fast)',
  )
  // jwt.sign / jwt.verify используют getJwtSecret(), не process.env.JWT_SECRET напрямую
  const directEnvAccess = [...src.matchAll(/jwt\.(sign|verify)\s*\([^)]*process\.env\.JWT_SECRET/g)]
  assert.equal(
    directEnvAccess.length,
    0,
    `jwt.sign/verify должны вызывать getJwtSecret() helper (не process.env.JWT_SECRET напрямую): ${directEnvAccess.map((m) => m[0]).join('; ')}`,
  )
})

test('auth.service.ts: bcrypt с ≥12 rounds для password hashing', () => {
  const src = readBackend('src/services/auth.service.ts')
  const hashCalls = [...src.matchAll(/bcrypt\.hash\(\s*[^,]+,\s*(\d+)\s*\)/g)]
  assert.ok(hashCalls.length >= 1, 'auth.service.ts должен вызывать bcrypt.hash минимум один раз')
  for (const call of hashCalls) {
    const rounds = parseInt(call[1], 10)
    assert.ok(rounds >= 12, `bcrypt rounds должен быть ≥12 для password hashing (получено ${rounds} в "${call[0]}")`)
  }
})

// ── C. CORS / CSP / helmet / rate-limit ─────────────────────────────────────

test('app.ts CORS allowlist: НЕ содержит wildcard origin (\'*\')', () => {
  const src = readBackend('src/app.ts')
  const corsBlock = src.match(/const\s+allowedOrigins\s*=\s*\[[\s\S]*?\]/)
  assert.ok(corsBlock, 'allowedOrigins array должен быть defined')
  const block = corsBlock![0]
  // Никаких bare '*' или 'null' в списке
  assert.ok(
    !/['"\`]\*['"\`]/.test(block),
    'allowedOrigins НЕ должен содержать wildcard \'*\' — это бы открыло CORS для любого origin',
  )
  // cors() callback не должен делать callback(null, true) для любого origin
  const corsCallbackBlock = src.match(/app\.use\(cors\(\{[\s\S]*?\}\)\)/)
  if (corsCallbackBlock) {
    assert.ok(
      /allowedOrigins\.includes\(origin\)/.test(corsCallbackBlock[0]),
      'CORS callback должен проверять origin через allowedOrigins.includes(...) (не бесконтрольно allow)',
    )
  }
})

test('app.ts: helmet mounted с contentSecurityPolicy directives (включая objectSrc=none и frameSrc=none)', () => {
  const src = readBackend('src/app.ts')
  assert.ok(/app\.use\(helmet\(/.test(src), 'app.ts должен mount helmet middleware')
  // CSP directives — критические для clickjacking + plugin injection
  const cspBlock = src.match(/contentSecurityPolicy\s*:\s*\{[\s\S]*?directives\s*:\s*\{([\s\S]*?)\}/)
  assert.ok(cspBlock, 'helmet contentSecurityPolicy.directives должен быть defined')
  const directives = cspBlock![1]
  assert.ok(/objectSrc\s*:\s*\[\s*["']'none'["']\s*\]/.test(directives), 'CSP objectSrc должен быть [\'none\'] (защита от plugin injection)')
  assert.ok(/frameSrc\s*:\s*\[\s*["']'none'["']\s*\]/.test(directives), 'CSP frameSrc должен быть [\'none\'] (защита от clickjacking)')
  assert.ok(/defaultSrc\s*:\s*\[\s*["']'self'["']\s*\]/.test(directives), 'CSP defaultSrc должен быть [\'self\']')

  // ⚠️ DEFERRED: CSP connectSrc сейчас содержит wildcard `https://*.evometr.ru`
  // (env-overridable через AI_GATEWAY_ORIGIN). Tightening per-env — это
  // SECURITY-HARDENING-1B (требует test matrix staging+prod+Mini App). Этот
  // тест НЕ блокирует wildcard, только документирует existence.
})

test('app.ts: global rateLimit + auth rateLimit + upload rateLimit все mounted', () => {
  const src = readBackend('src/app.ts')
  // Global rate-limit (300/15min) + stricter auth (5/15min) + upload (20/15min)
  const rateLimitCalls = [...src.matchAll(/rateLimit\s*\(\s*\{[\s\S]*?windowMs[\s\S]*?max\s*:\s*(\d+)/g)]
  assert.ok(rateLimitCalls.length >= 3, `app.ts должен иметь ≥3 rateLimit configurations (global/auth/upload); найдено ${rateLimitCalls.length}`)
  // Auth limiter — stricter (max 5)
  assert.ok(
    /authLimiter\s*=\s*rateLimit\(/.test(src),
    'app.ts должен иметь authLimiter (stricter rate-limit для login/signup/telegram-miniapp)',
  )
  // 3 mount points для auth limiter
  for (const path of ['/api/auth/login', '/api/auth/signup', '/api/auth/telegram-miniapp']) {
    assert.ok(
      new RegExp(`app\\.use\\(\\s*['"\`]${path.replace(/[/-]/g, '\\$&')}['"\`]\\s*,\\s*authLimiter`).test(src),
      `authLimiter должен быть mounted на "${path}"`,
    )
  }
})

// ── D. Token-bearing fields never leak to API responses ─────────────────────

test('avito.controller.ts: 0 response shapes с access_token / refresh_token / client_secret', () => {
  const src = readBackend('src/controllers/avito.controller.ts')
  // Sliding scan: каждый res.json(...) / res.status().json(...) call не должен
  // содержать любое из forbidden secret fields
  const responseCalls = [...src.matchAll(/res\.(?:status\(\s*\d+\s*\)\.)?json\(([\s\S]*?)\)/g)]
  const forbidden = ['accessToken', 'access_token', 'refreshToken', 'refresh_token', 'clientSecret', 'client_secret']
  for (const call of responseCalls) {
    const body = call[1]
    for (const field of forbidden) {
      assert.ok(
        !new RegExp(`\\b${field}\\b\\s*:`).test(body),
        `avito.controller.ts response shape не должен включать "${field}" — это leak. Body: ${body.slice(0, 200)}`,
      )
    }
  }
})

test('settings.service.ts mapApiKey: response shape whitelist (no key / token / key_hash)', () => {
  // Уже covered в settings.contract.test.ts; здесь re-pinning что это invariant
  // защищает API key plaintext leakage даже если Prisma fallback хранит plaintext at-rest.
  const src = readBackend('src/services/settings.service.ts')
  const mapApiKey = src.match(/function\s+mapApiKey\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/)
  assert.ok(mapApiKey, 'mapApiKey helper должен существовать в settings.service.ts')
  const body = mapApiKey![1]
  for (const re of [/\btoken\s*:/, /\bkey\s*:[^_]/, /\bkey_hash\s*:/, /\bpassword\s*:/]) {
    assert.ok(!re.test(body), `mapApiKey не должен возвращать поле, матчающее ${re}. Body: ${body.slice(0, 200)}`)
  }
})

// ── E. Pinned deferred items (will NOT fail unless they're regressed) ──────

test('PINNED DEFERRED — APIKEY-HASH-AT-REST-1: Prisma ApiKey schema всё ещё имеет plaintext `key` field', () => {
  // Этот тест НЕ требует исправления — он pins текущее состояние, чтобы:
  //   - audit-отчёт оставался актуальным
  //   - случайное partial-fix (например, добавление key_hash без удаления key)
  //     не прошло незамеченным
  // После APIKEY-HASH-AT-REST-1 (schema change + migration + owner approval)
  // этот тест нужно обновить (либо удалить если field key полностью removed).
  const schema = readBackend('prisma/schema.prisma')
  const apiKeyModel = schema.match(/model\s+ApiKey\s*\{[\s\S]*?\n\}/)
  assert.ok(apiKeyModel, 'ApiKey Prisma model должен существовать')
  const body = apiKeyModel![0]
  // Document current state: plaintext `key` field exists. NOT a failure condition.
  const hasPlaintextKey = /\n\s*key\s+String\s+@unique/.test(body)
  const hasKeyHash = /\n\s*keyHash\s+String/.test(body) || /\n\s*key_hash\s+String/.test(body)
  // While neither key migration is complete: plaintext key still there, key_hash not yet.
  // After APIKEY-HASH-AT-REST-1: hasKeyHash должен стать true. Test даёт visibility.
  assert.equal(
    hasPlaintextKey,
    true,
    'PINNED: Prisma ApiKey schema всё ещё имеет plaintext `key String @unique` (deferred APIKEY-HASH-AT-REST-1). Если поле было удалено — обнови тест.',
  )
  assert.equal(
    hasKeyHash,
    false,
    'PINNED: Prisma ApiKey schema ПОКА не имеет keyHash field. После APIKEY-HASH-AT-REST-1 — обнови тест.',
  )
})

test('PINNED DEFERRED — AVITO-TOKEN-ENCRYPT-AT-REST-1: Avito tokens всё ещё хранятся plaintext', () => {
  // Pins current state до AVITO-TOKEN-ENCRYPT-AT-REST-1. После encryption-at-rest:
  // обнови тест или удали.
  // BL-209: avito-token.service.ts теперь owns the refresh UPDATE; OAuth callback
  // upserts plaintext tokens из avito-oauth.service.ts.
  const tokenSrc = readBackend('src/services/avito/avito-token.service.ts')
  const oauthSrc = readBackend('src/services/avito/avito-oauth.service.ts')
  // Подтверждаем: refresh UPDATE пишет plaintext access_token в avito-token.service.ts
  assert.ok(
    /access_token\s*:\s*tokens\.accessToken/.test(tokenSrc),
    'PINNED: avito-token.service.ts всё ещё писать access_token plaintext (deferred AVITO-TOKEN-ENCRYPT-AT-REST-1)',
  )
  // Подтверждаем: OAuth callback upsert тоже пишет plaintext
  assert.ok(
    /access_token\s*:\s*tokens\.accessToken/.test(oauthSrc),
    'PINNED: avito-oauth.service.ts upsert всё ещё писать access_token plaintext (deferred AVITO-TOKEN-ENCRYPT-AT-REST-1)',
  )
  // BL-210: avito.service.ts deleted; the canonical surface is now
  // services/avito/index.ts (composition only — no business logic, no
  // encryption helpers either).
  const barrelSrc = readBackend('src/services/avito/index.ts')
  for (const [label, src] of [
    ['services/avito/index.ts', barrelSrc],
    ['avito-token.service.ts', tokenSrc],
    ['avito-oauth.service.ts', oauthSrc],
  ] as const) {
    assert.ok(
      !/function\s+(encryptAvitoToken|decryptAvitoToken|encryptToken|decryptToken)\b/.test(src),
      `PINNED: ${label} ПОКА не имеет encryptToken/decryptToken helpers. После AVITO-TOKEN-ENCRYPT-AT-REST-1 — обнови тест.`,
    )
  }
})

test('PINNED DEFERRED — SECURITY-HARDENING-1B: CSP connectSrc всё ещё содержит wildcard *.evometr.ru', () => {
  // Pins current state. После CSP tightening (per-env explicit list):
  // обнови тест или удали.
  const src = readBackend('src/app.ts')
  const cspWildcard = /["']https:\/\/\*\.evometr\.ru["']/.test(src)
  assert.equal(
    cspWildcard,
    true,
    'PINNED: app.ts CSP connectSrc всё ещё содержит default wildcard "https://*.evometr.ru" (env-overridable через AI_GATEWAY_ORIGIN). Tightening — SECURITY-HARDENING-1B.',
  )
})
