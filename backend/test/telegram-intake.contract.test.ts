import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Telegram intake contract regression tests (ARCH-REFACTOR-1G.5)
//
// Telegram intake connects multiple systems: the Telegram bot process, the
// CRM backend, the EU AI gateway, the AI credit ledger, and CRM client/deal/
// task creation. A silent regression in any of these layers can result in:
//   - data leak (lead created under wrong user)
//   - financial leak (AI coin charged on fallback when it shouldn't be)
//   - financial double-charge
//   - account-link hijacking (token reuse)
//   - admin AI Finance dashboard losing cost data
//
// These tests use the same source-scan pattern as 1G.3/1G.4 — no Prisma
// mocking, no test DB, no Telegram network. They lock down call relationships
// and the 3-state AI coin invariant documented in
// `ai-workspace/architecture/comisio-qa-testing-contracts.md`.
//
// 3-state AI coin policy (verified from code on 2026-06-02):
//   • Provider success → aiUsed=true → spendAiCredits with callStatus 'success' → 1 coin.
//   • Provider error/timeout → aiUsed=false → no spendAiCredits call → 0 coins.
//   • No API key configured → aiUsed=false → no spendAiCredits call → 0 coins.
//   • Race (parse OK, spend threw) → coinsSpent=0 + warnings:['coins_spend_failed'].
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

function readBotSource(relativePath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'telegram-bot', relativePath), 'utf8')
}

// ─────────────────────────────────────────────────────────────────────────────
// A. Bot route authentication (hasBotAccess gate)
// ─────────────────────────────────────────────────────────────────────────────

test('telegram.controller.ts hasBotAccess reads TELEGRAM_BOT_SECRET env + x-telegram-bot-secret header', () => {
  const src = readSource('src/controllers/telegram.controller.ts')
  assert.ok(
    /function hasBotAccess\([^)]*\)\s*\{[\s\S]*?process\.env\.TELEGRAM_BOT_SECRET[\s\S]*?req\.headers\[['"]x-telegram-bot-secret['"]\]/.test(src),
    'hasBotAccess must compare process.env.TELEGRAM_BOT_SECRET to x-telegram-bot-secret header',
  )
  // Boolean() guard prevents truthy-empty-string bypass when env is undefined.
  assert.ok(
    /return\s+Boolean\(secret\s+&&\s+req\.headers\[['"]x-telegram-bot-secret['"]\]\s*===\s*secret\)/.test(src),
    'hasBotAccess must use Boolean(secret && header === secret) — never returns true when env is unset',
  )
})

test('telegram.controller.ts every bot intake handler calls hasBotAccess first', () => {
  const src = readSource('src/controllers/telegram.controller.ts')
  // High-risk handlers that create CRM entities or read user-scoped data.
  const guardedHandlers = [
    'botLink',
    'botCreateLead',
    'botParseLead',
    'botCreateParsedLead',
    'botStatus',
    'botToday',
    'botStats',
    'botRentDeals',
    'botScheduleShowing',
    'botRentAction',
    'botRentStage',
    'botPendingReminders',
    'botPendingPostShowing',
    'botPendingFollowUps',
    'botGetAiBalance',
  ]
  for (const fn of guardedHandlers) {
    const re = new RegExp(
      `export async function ${fn}\\([^)]*\\)[\\s\\S]*?if\\s*\\(!hasBotAccess\\(req\\)\\)\\s*return\\s*botUnauthorized\\(res\\)`,
    )
    assert.ok(re.test(src), `${fn} must call hasBotAccess + botUnauthorized first`)
  }
})

test('telegram.controller.ts botUnauthorized responds with HTTP 401', () => {
  const src = readSource('src/controllers/telegram.controller.ts')
  assert.ok(
    /function botUnauthorized\(res: Response\)\s*\{\s*res\.status\(401\)/.test(src),
    'botUnauthorized must respond with HTTP 401',
  )
})

test('telegram.routes.ts mounts authMiddleware on USER-facing endpoints (not bot endpoints)', () => {
  // User-facing endpoints (called by frontend SettingsPage) need the standard
  // authMiddleware; bot endpoints use the x-telegram-bot-secret header check.
  const src = readSource('src/routes/telegram.routes.ts')
  assert.ok(
    /router\.get\(\s*['"]\/connection['"]\s*,\s*authMiddleware/.test(src),
    'GET /connection must use authMiddleware',
  )
  assert.ok(
    /router\.post\(\s*['"]\/link-token['"]\s*,\s*authMiddleware/.test(src),
    'POST /link-token must use authMiddleware',
  )
  assert.ok(
    /router\.delete\(\s*['"]\/connection['"]\s*,\s*authMiddleware/.test(src),
    'DELETE /connection must use authMiddleware',
  )
})

test('telegram.routes.ts /webhook/test only registered outside production', () => {
  const src = readSource('src/routes/telegram.routes.ts')
  assert.ok(
    /if\s*\(process\.env\.NODE_ENV\s*!==\s*['"]production['"]\)\s*\{[\s\S]*?\/webhook\/test/.test(src),
    '/webhook/test must be guarded by NODE_ENV check',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// B. Account-link flow (/start RIELT-XXXX → linkChatByToken)
// ─────────────────────────────────────────────────────────────────────────────

test('telegram.service.ts linkChatByToken checks token validity (TOKEN_INVALID / TOKEN_EXPIRED)', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function linkChatByToken[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(block.length > 0, 'linkChatByToken not found')
  assert.ok(
    /prisma\.telegramLinkToken\.findUnique\(\s*\{\s*where:\s*\{\s*token:\s*normalizedToken\s*\}/.test(block),
    'must lookup token by normalizedToken',
  )
  assert.ok(
    /if\s*\(!linkToken\s*\|\|\s*linkToken\.usedAt\)\s*throw new Error\(['"]TOKEN_INVALID['"]\)/.test(block),
    'must throw TOKEN_INVALID when token is missing or already used (anti-replay)',
  )
  assert.ok(
    /if\s*\(linkToken\.expiresAt\.getTime\(\)\s*<\s*Date\.now\(\)\)\s*throw new Error\(['"]TOKEN_EXPIRED['"]\)/.test(block),
    'must throw TOKEN_EXPIRED when token is past expiresAt',
  )
})

test('telegram.service.ts linkChatByToken marks token as used atomically', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function linkChatByToken[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  // userSettings upsert + token mark-used must be in a single $transaction so
  // a partial failure can't link a chat without burning the token (would
  // allow the token to be reused).
  assert.ok(
    /prisma\.\$transaction\(\[[\s\S]*?prisma\.userSettings\.upsert[\s\S]*?prisma\.telegramLinkToken\.update[\s\S]*?usedAt:\s*new Date\(\)/.test(block),
    'linkChatByToken must run upsert(userSettings) + update(telegramLinkToken usedAt) inside prisma.$transaction',
  )
})

test('telegram.service.ts linkChatByToken normalizes token to uppercase before lookup', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function linkChatByToken[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  // /start RIELT-xxxxx and /start RIELT-XXXXX must resolve to the same token.
  assert.ok(
    /const normalizedToken = token\.trim\(\)\.toUpperCase\(\)/.test(block),
    'token must be normalized to upper-case before findUnique',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// C. /lead manual flow + AI parse flow ownership
// ─────────────────────────────────────────────────────────────────────────────

test('telegram.service.ts createLeadFromTelegram resolves user via findSettingsByChatId', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function createLeadFromTelegram[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(block.length > 0, 'createLeadFromTelegram not found')
  assert.ok(
    /const settings = await findSettingsByChatId\(input\.chatId\)/.test(block),
    'must resolve userId via findSettingsByChatId(chatId) — never trust chatId as a user identifier',
  )
})

test('telegram.service.ts createLeadFromTelegram passes settings.userId (not chatId) to clientsService/dealsService', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function createLeadFromTelegram[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /clientsService\.createClient\(settings\.userId,/.test(block),
    'createClient must receive settings.userId, not chatId',
  )
  assert.ok(
    /dealsService\.createDeal\(settings\.userId,/.test(block),
    'createDeal must receive settings.userId, not chatId',
  )
  assert.ok(
    /userId:\s*settings\.userId/.test(block),
    'dealTask.create must set userId: settings.userId',
  )
})

test('telegram.service.ts createParsedLeadFromTelegram delegates to createLeadFromTelegram (single creation path)', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function createParsedLeadFromTelegram[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(block.length > 0, 'createParsedLeadFromTelegram not found')
  assert.ok(
    /return createLeadFromTelegram\(/.test(block),
    'createParsedLeadFromTelegram must delegate to createLeadFromTelegram — single source of truth for entity creation',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// D. 3-state AI coin invariant (the P0 financial contract)
// ─────────────────────────────────────────────────────────────────────────────

test('ai-intake.service.ts parseIntakeMessage spends coins ONLY when parseResult.aiUsed === true', () => {
  const src = readSource('src/services/ai-intake.service.ts')
  // The spend must be GUARDED by `if (parseResult.aiUsed)` — never unconditional.
  assert.ok(
    /if\s*\(parseResult\.aiUsed\)\s*\{\s*try\s*\{\s*await spendAiCredits\(/.test(src),
    'spendAiCredits must be inside `if (parseResult.aiUsed) { try { await spendAiCredits(...) ... }`',
  )
})

test('ai-intake.service.ts parseIntakeMessage spend call uses callStatus: "success" and full usage data', () => {
  const src = readSource('src/services/ai-intake.service.ts')
  const spendBlock = src.match(/await spendAiCredits\([\s\S]*?\}\)/)?.[0] ?? ''
  assert.ok(spendBlock.length > 0, 'spendAiCredits call not found')
  // Each field must be present — if any is dropped, the AI Finance ledger
  // loses cost/duration/token data for this action.
  for (const field of [
    "provider: 'anthropic'",
    'model: parseResult.model',
    'inputTokens: parseResult.inputTokens',
    'outputTokens: parseResult.outputTokens',
    'providerCostUsd: parseResult.providerCostUsd',
    'providerCostRub: parseResult.providerCostRub',
    'durationMs: parseResult.durationMs',
    "callStatus: 'success'",
  ]) {
    assert.ok(spendBlock.includes(field), `spendAiCredits options must include "${field}"`)
  }
})

test('ai-intake.service.ts parseIntakeMessage does NOT call spendAiCredits in the fallback (aiUsed=false) branch', () => {
  const src = readSource('src/services/ai-intake.service.ts')
  // The else branch must NOT contain a spendAiCredits call.
  const elseBlock = src.match(/\}\s*else\s*\{\s*\/\/[^\n]*[fF]allback[\s\S]*?\}\s*(?=\n\s*return)/)?.[0] ?? ''
  assert.ok(elseBlock.length > 0, 'fallback else branch not found in parseIntakeMessage')
  assert.ok(
    !/spendAiCredits/.test(elseBlock),
    'fallback branch (aiUsed=false) must NOT call spendAiCredits — would charge for local fallback',
  )
  assert.ok(
    /warnings\.push\(['"]fallback_low_confidence['"]\)/.test(elseBlock),
    'fallback branch must add fallback_low_confidence warning',
  )
})

test('ai-intake.service.ts coinsSpent stays 0 when spendAiCredits throws (race condition)', () => {
  const src = readSource('src/services/ai-intake.service.ts')
  // The try/catch around spendAiCredits must push 'coins_spend_failed' warning
  // and leave coinsSpent at 0 (initialized at the top of the function).
  assert.ok(
    /catch\s*\{[\s\S]*?warnings\.push\(['"]coins_spend_failed['"]\)/.test(src),
    'race condition: spendAiCredits throwing must push coins_spend_failed warning + leave coinsSpent at 0',
  )
  // coinsSpent only set to 1 INSIDE the try block, after successful await.
  assert.ok(
    /await spendAiCredits\([\s\S]*?\}\)\s*coinsSpent = 1/.test(src),
    'coinsSpent = 1 must come AFTER successful await spendAiCredits (inside try)',
  )
})

test('ai-intake.service.ts parseIntakeMessage checks balance before calling provider (avoid waste on insufficient credits)', () => {
  const src = readSource('src/services/ai-intake.service.ts')
  // checkAiBalance must come BEFORE parseLeadText. If reversed, the user
  // pays AI tokens to the provider but never spends a coin.
  const fnBlock = src.match(/export async function parseIntakeMessage[\s\S]*?(?=\nexport |\n$)/)?.[0] ?? ''
  const balanceIdx = fnBlock.indexOf('checkAiBalance')
  const parseIdx = fnBlock.indexOf('parseLeadText')
  assert.ok(balanceIdx > 0, 'checkAiBalance call must be present')
  assert.ok(parseIdx > 0, 'parseLeadText call must be present')
  assert.ok(
    balanceIdx < parseIdx,
    'checkAiBalance must be called BEFORE parseLeadText to avoid paying provider for an unspendable result',
  )
})

test('ai-intake.service.ts parseIntakeMessage throws on AiBlockedError / InsufficientCreditsError (no silent skip)', () => {
  const src = readSource('src/services/ai-intake.service.ts')
  assert.ok(
    /if\s*\(balanceCheck\.reason === ['"]ai_blocked['"]\)\s*throw new AiBlockedError/.test(src),
    'must throw AiBlockedError when balanceCheck.reason === "ai_blocked"',
  )
  assert.ok(
    /throw new InsufficientCreditsError\(balanceCheck\.balance,\s*balanceCheck\.cost\)/.test(src),
    'must throw InsufficientCreditsError with current balance + cost (frontend uses these to render error)',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// E. claude.service.ts: parseLeadText 3-state contract
// ─────────────────────────────────────────────────────────────────────────────

test('claude.service.ts parseLeadText returns aiUsed=false + local-fallback when no API key configured', () => {
  const src = readSource('src/services/claude.service.ts')
  // First branch in parseLeadText: if no gateway URL and no direct API key,
  // return immediately with aiUsed: false. Critical for billing — see policy
  // state 3 in the header comment.
  assert.ok(
    /if\s*\(!gatewayUrl\s*&&\s*!directApiKey\)\s*\{\s*return\s*\{[\s\S]*?aiUsed:\s*false[\s\S]*?durationMs:\s*0/.test(src),
    'parseLeadText must return aiUsed:false when both gateway and direct key are missing',
  )
})

test('claude.service.ts parseLeadText returns aiUsed=false on caught provider error (no silent charge)', () => {
  const src = readSource('src/services/claude.service.ts')
  // The catch block must return a result with aiUsed: false so that the
  // caller (parseIntakeMessage) does not call spendAiCredits.
  const catchBlock = src.match(/\}\s*catch\s*\(err\)\s*\{[\s\S]*?return\s*\{[\s\S]*?\}/)?.[0] ?? ''
  assert.ok(
    /aiUsed:\s*false/.test(catchBlock),
    'catch branch must return aiUsed: false — prevents charging on provider error',
  )
  assert.ok(
    /model:\s*['"]local-fallback['"]/.test(catchBlock),
    'catch branch must return model: "local-fallback" so ledger never references the real provider model on failure',
  )
})

test('claude.service.ts parseLeadText success path populates inputTokens/outputTokens/providerCost/durationMs', () => {
  const src = readSource('src/services/claude.service.ts')
  // Success return statement must include all usage fields so the ledger
  // gets accurate cost/duration/token data.
  const successReturn = src.match(/return\s*\{\s*parsed,[\s\S]*?aiUsed:\s*true[\s\S]*?\}/)?.[0] ?? ''
  assert.ok(successReturn.length > 0, 'success return not found')
  for (const field of ['inputTokens', 'outputTokens', 'providerCostUsd', 'providerCostRub', 'durationMs']) {
    assert.ok(successReturn.includes(field), `success return must include ${field}`)
  }
})

test('claude.service.ts EU gateway path uses HMAC signature header (not bare API key)', () => {
  const src = readSource('src/services/claude.service.ts')
  assert.ok(
    /computeGatewaySignature\(timestamp,\s*bodyStr,\s*gatewaySecret\)/.test(src),
    'EU gateway path must compute HMAC signature via computeGatewaySignature',
  )
  assert.ok(
    /['"]x-gateway-timestamp['"]\s*:\s*timestamp/.test(src),
    'EU gateway request must include x-gateway-timestamp header',
  )
  assert.ok(
    /['"]x-gateway-signature['"]\s*:\s*sig/.test(src),
    'EU gateway request must include x-gateway-signature header',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// F. ai-credits.service.ts: spendAiCredits ledger discipline
// ─────────────────────────────────────────────────────────────────────────────

test('ai-credits.service.ts spendAiCredits writes aiUsageLedger row with type="usage" and creditsDelta=-cost', () => {
  const src = readSource('src/services/ai-credits.service.ts')
  const spendBlock = src.match(/export async function spendAiCredits[\s\S]*?(?=\nexport |\n\/\/ ─)/)?.[0] ?? ''
  assert.ok(spendBlock.length > 0, 'spendAiCredits not found')
  assert.ok(
    /tx\.aiUsageLedger\.create\(\s*\{\s*data:\s*\{[\s\S]*?type:\s*['"]usage['"]/.test(spendBlock),
    'must create aiUsageLedger row with type: "usage" — admin Finance filters on this',
  )
  assert.ok(
    /creditsDelta:\s*-cost/.test(spendBlock),
    'creditsDelta must be -cost (negative for usage)',
  )
})

test('ai-credits.service.ts spendAiCredits passes all SpendOptions through to ledger row', () => {
  const src = readSource('src/services/ai-credits.service.ts')
  const spendBlock = src.match(/export async function spendAiCredits[\s\S]*?(?=\nexport |\n\/\/ ─)/)?.[0] ?? ''
  // Every option field must be persisted to the ledger so admin AI Finance
  // can report correctly. Removing any of these silently loses data.
  for (const field of [
    'provider: options.provider',
    'model: options.model',
    'inputTokens: options.inputTokens',
    'outputTokens: options.outputTokens',
    'cachedInputTokens: options.cachedInputTokens',
    'durationMs: options.durationMs',
    'callStatus: options.callStatus',
    'relatedEntityType: options.relatedEntityType',
    'relatedEntityId: options.relatedEntityId',
  ]) {
    assert.ok(spendBlock.includes(field), `spendAiCredits must persist ${field}`)
  }
  // Decimal fields (providerCostUsd/Rub) wrapped in new Prisma.Decimal(...)
  assert.ok(
    /providerCostUsd:\s*options\.providerCostUsd\s*!=\s*null[\s\S]*?new Prisma\.Decimal\(options\.providerCostUsd\)/.test(spendBlock),
    'providerCostUsd must be wrapped in new Prisma.Decimal',
  )
  assert.ok(
    /providerCostRub:\s*options\.providerCostRub\s*!=\s*null[\s\S]*?new Prisma\.Decimal\(options\.providerCostRub\)/.test(spendBlock),
    'providerCostRub must be wrapped in new Prisma.Decimal',
  )
})

test('ai-credits.service.ts spendAiCredits uses atomic transaction with anti-race conditional updateMany', () => {
  const src = readSource('src/services/ai-credits.service.ts')
  const spendBlock = src.match(/export async function spendAiCredits[\s\S]*?(?=\nexport |\n\/\/ ─)/)?.[0] ?? ''
  // The conditional updateMany prevents double-spend if two concurrent
  // requests both pass the pre-check.
  assert.ok(
    /prisma\.\$transaction\(\s*async\s*\(\s*tx\s*\)\s*=>\s*\{[\s\S]*?tx\.aiCreditAccount\.updateMany\(/.test(spendBlock),
    'spend must run inside prisma.$transaction with updateMany (anti-race)',
  )
  assert.ok(
    /monthlyCreditsUsed:\s*\{\s*lte:\s*account\.monthlyCreditsLimit\s*-\s*fromMonthly\s*\}/.test(spendBlock),
    'updateMany WHERE must constrain monthlyCreditsUsed to prevent over-spend race',
  )
  assert.ok(
    /purchasedCreditsBalance:\s*\{\s*gte:\s*fromPurchased\s*\}/.test(spendBlock),
    'updateMany WHERE must constrain purchasedCreditsBalance to prevent over-spend race',
  )
  assert.ok(
    /if\s*\(updated\.count === 0\)\s*\{\s*throw new InsufficientCreditsError/.test(spendBlock),
    'must throw InsufficientCreditsError when concurrent spend won the race (updated.count === 0)',
  )
})

test('ai-credits.service.ts spendAiCredits checks isAiBlocked flag', () => {
  const src = readSource('src/services/ai-credits.service.ts')
  const spendBlock = src.match(/export async function spendAiCredits[\s\S]*?(?=\nexport |\n\/\/ ─)/)?.[0] ?? ''
  assert.ok(
    /if\s*\(account\.isAiBlocked\)\s*throw new AiBlockedError/.test(spendBlock),
    'spendAiCredits must throw AiBlockedError when account.isAiBlocked is true',
  )
  // The updateMany WHERE must also include isAiBlocked: false so an admin
  // who blocks an account mid-flight can't be overridden by the spend.
  assert.ok(
    /isAiBlocked:\s*false/.test(spendBlock),
    'updateMany WHERE must include isAiBlocked: false (block mid-flight check)',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// G. Telegram bot environment safety
// ─────────────────────────────────────────────────────────────────────────────

test('telegram-bot/src/bot.js reads CRM_API_URL from process.env (with localhost default)', () => {
  const src = readBotSource('src/bot.js')
  assert.ok(
    /process\.env\.CRM_API_URL\s*\|\|\s*['"]http:\/\/127\.0\.0\.1:5001\/api['"]/.test(src),
    'bot.js must read CRM_API_URL from env with localhost default — never hardcode production URL',
  )
})

test('telegram-bot/src/bot.js does not hardcode evometr.ru or comisio.ru production URLs in runtime calls', () => {
  const src = readBotSource('src/bot.js')
  // The bot must not have a hardcoded prod URL — env-driven only. Comments
  // may reference URLs for documentation; only check for URLs in string
  // literals that look like API endpoint references.
  // Allow `https://t.me/...` (legit Telegram URL constructions).
  const productionApiLiteral = /['"][^'"]*api\.comisio\.ru[^'"]*['"]|['"][^'"]*api\.evometr\.ru[^'"]*['"]/g
  const matches = src.match(productionApiLiteral) ?? []
  assert.equal(
    matches.length, 0,
    `bot.js must not hardcode production API URLs (env-only). Found: ${matches.join(', ')}`,
  )
})

test('telegram-bot/src/bot.js does not log raw tokens or secrets', () => {
  const src = readBotSource('src/bot.js')
  // Guard against patterns that would actually leak secret VALUES:
  //  1. Template-literal interpolation: console.X(`...${SECRET}...`)
  //  2. Direct env access:               console.X(process.env.SECRET)
  //  3. Bare `token` / `secret` ident:   console.X(token, ...)  / console.X(secret, ...)
  // We intentionally do NOT flag plain string mentions like
  // `console.error('TELEGRAM_BOT_SECRET is required')` — that is a startup
  // validation message, not a secret value.
  const banned: Array<{ re: RegExp; reason: string }> = [
    {
      re: /console\.(log|error|warn|info)\([^)]*\$\{[^}]*\b(BOT_TOKEN|TELEGRAM_BOT_SECRET|CRM_BOT_KEY|JWT_SECRET|SUPABASE_SERVICE_ROLE_KEY|ANTHROPIC_API_KEY|AI_GATEWAY_SHARED_SECRET)\b/,
      reason: 'template-literal interpolation of a secret env var',
    },
    {
      re: /console\.(log|error|warn|info)\([^)]*process\.env\.(BOT_TOKEN|TELEGRAM_BOT_SECRET|CRM_BOT_KEY|JWT_SECRET|SUPABASE_SERVICE_ROLE_KEY|ANTHROPIC_API_KEY|AI_GATEWAY_SHARED_SECRET)/,
      reason: 'direct process.env.SECRET inside console.X(...)',
    },
    {
      re: /console\.(log|error|warn|info)\(\s*token\s*[,)]/,
      reason: 'bare `token` identifier logged as first argument',
    },
    {
      re: /console\.(log|error|warn|info)\(\s*secret\s*[,)]/,
      reason: 'bare `secret` identifier logged as first argument',
    },
  ]
  for (const { re, reason } of banned) {
    assert.ok(!re.test(src), `bot.js must never log raw secrets/tokens — ${reason}. Pattern: ${re}`)
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// H. parseIntakeFromTelegram safe-error wrapper (no leak on AI error)
// ─────────────────────────────────────────────────────────────────────────────

test('telegram.service.ts parseIntakeFromTelegram catches credit errors and returns aiSkipped (no 500)', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function parseIntakeFromTelegram[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(block.length > 0, 'parseIntakeFromTelegram not found')
  assert.ok(
    /catch\s*\(err\)\s*\{[\s\S]*?err instanceof InsufficientCreditsError[\s\S]*?err instanceof AiBlockedError/.test(block),
    'parseIntakeFromTelegram must handle both InsufficientCreditsError and AiBlockedError',
  )
  assert.ok(
    /aiSkipped:\s*true as const/.test(block),
    'error response must include aiSkipped: true so the bot can show a friendly fallback message',
  )
})

test('telegram.service.ts parseIntakeFromTelegram uses settings.userId resolved via chatId (no trust in chatId)', () => {
  const src = readSource('src/services/telegram.service.ts')
  const block = src.match(/export async function parseIntakeFromTelegram[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /const settings = await findSettingsByChatId\(chatId\)/.test(block),
    'parseIntakeFromTelegram must resolve userId via findSettingsByChatId(chatId)',
  )
  assert.ok(
    /userId:\s*settings\.userId/.test(block),
    'parseIntakeMessage call must use userId: settings.userId',
  )
})
