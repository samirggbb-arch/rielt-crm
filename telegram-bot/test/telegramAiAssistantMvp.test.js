'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-AI-ASSISTANT-MVP-1 — assistant intent detection + deterministic rendering. The layer is
// deterministic (no AI call yet), so it uses a NON-AI "📋 Ассистент" label; reply-coach honestly
// reports it needs the (not-yet-built) backend assistant AI route. No CRM writes.

const {
  parseAssistantQuestion,
  renderDailyCard,
  renderRiskCard,
  renderClientStatusCard,
  renderAssistantAnswer,
  ASSIST_COPY,
} = require('../src/aiAssistant')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

// ── AC1/AC2 — detection of all four sub-intents ─────────────────────────────────────────
test('AC1/AC2: detects daily / risk / reply_coach / client_status', () => {
  const cases = {
    'Что мне сегодня делать?': 'daily',
    'С чего начать день?': 'daily',
    'Какие задачи самые важные?': 'daily',
    'Кого я теряю?': 'risk',
    'Кому давно не писал?': 'risk',
    'Каких клиентов надо срочно вернуть?': 'risk',
    'Кому написать сейчас?': 'risk',
    'Что ответить клиенту: дорого, мы подумаем': 'reply_coach',
    'Как ответить: нам надо подумать': 'reply_coach',
    'Что написать клиенту, если он пропал?': 'reply_coach',
    'Как дожать клиента, который сказал дорого?': 'reply_coach',
    'Что по клиенту Алина?': 'client_status',
    'Что известно по Алине?': 'client_status',
    'Кратко по клиенту Руслан': 'client_status',
  }
  for (const [text, kind] of Object.entries(cases)) {
    const r = parseAssistantQuestion(text)
    assert.ok(r && r.kind === kind, `${JSON.stringify(text)} → ${r && r.kind} (want ${kind})`)
  }
})

test('client_status extracts + stems the client name', () => {
  const r = parseAssistantQuestion('Что по клиенту Алине?')
  assert.equal(r.kind, 'client_status')
  assert.equal(r.clientQuery, 'Алине')
  assert.ok(r.clientStem && r.clientStem.length >= 3 && 'Алине'.startsWith(r.clientStem))
})

test('assistant does NOT misfire on lead/task/note/property/match/chatter', () => {
  for (const t of [
    'Добавь объект: 2к, 64 м2, 8.4 млн',
    'Подбери Алине квартиру',
    'Создай клиента Алина, телефон +79991234567',
    'напомни завтра в 12 позвонить Анне',
    'заметка по Анне: любит центр',
    'Алинв хрчуeт снябю квадрати тпи команты бюдхет 64к',
    'Привет, как дела?',
  ]) {
    assert.equal(parseAssistantQuestion(t), null, `must not match: ${t}`)
  }
})

// ── daily / risk rendering from a /bot/today dashboard (NON-AI label, real data) ─────────
const TODAY = {
  overdueTasks: [{ title: 'Позвонить Руслану', daysOverdue: 3 }],
  tasksToday: [{ title: 'Отправить подборку' }],
  staleDeals: [{ clientName: 'Алина', stage: 'inquiry', daysSinceUpdate: 9 }],
  stuckDeals: [{ clientName: 'Марина', stage: 'call', daysSinceUpdate: 14 }],
  showingsToday: [{ clientName: 'Иван', scheduledAt: '2026-06-18T12:00:00Z' }],
}

test('AC daily: renders priorities with a NON-AI label (no fake 🧠)', () => {
  const card = renderDailyCard(TODAY)
  assert.ok(card.includes('📋') && card.includes('Ассистент'))
  assert.ok(!card.includes('🧠'), 'deterministic → no fake AI label')
  assert.ok(card.includes('Просроченные задачи') && card.includes('Позвонить Руслану'))
  assert.ok(card.includes('Клиенты без следующего шага') && card.includes('Алина'))
  assert.ok(card.includes('Рекомендация'))
})

test('AC risk: renders lost-lead risk; empty dashboard → honest "no risk"', () => {
  const risk = renderRiskCard(TODAY)
  assert.ok(/рискуете потерять|теряете/.test(risk) && risk.includes('Марина'))
  assert.ok(risk.includes('Что сделать'))
  const empty = renderRiskCard({ overdueTasks: [], staleDeals: [], stuckDeals: [] })
  assert.ok(/рисков по данным CRM нет|не вижу/.test(empty))
  assert.ok(!empty.includes('🧠'))
})

test('AC daily: empty dashboard → honest "всё спокойно", no fabrication', () => {
  const card = renderDailyCard({ overdueTasks: [], tasksToday: [], staleDeals: [], stuckDeals: [], showingsToday: [] })
  assert.ok(/всё спокойно/.test(card))
})

// ── client status from real context only (no hallucination) ─────────────────────────────
test('AC4: client status renders real context fields; missing → says so', () => {
  const card = renderClientStatusCard('Алина', { budget: 8000000, dealType: 'sale', status: 'Hot', request: 'аренда 2к', notesSummary: 'любит центр' })
  assert.ok(card.includes('Кратко по Алина'))
  assert.ok(card.includes('бюджет: 8000000') && card.includes('интерес: покупка') && card.includes('статус: Hot'))
  assert.ok(!card.includes('🧠'))
  const sparse = renderClientStatusCard('Руслан', null)
  assert.ok(/подробностей в CRM пока нет/.test(sparse), 'no invented details when context is empty')
})

// ── AC3 — reply-coach failure copy is honest (no fake 🧠) ────────────────────────────────
test('AC3: reply-coach unavailable copy is honest — no fake 🧠 label', () => {
  assert.ok(/не удалось|попробуйте позже/i.test(ASSIST_COPY.replyCoachUnavailable))
  assert.ok(!ASSIST_COPY.replyCoachUnavailable.includes('🧠'), 'no fake 🧠 label on failure')
})

// real AI answer rendering uses the 🧠 label (only on a successful backend call)
test('renderAssistantAnswer renders 🧠 with reply variants; empty answer → "" (no empty card)', () => {
  const card = renderAssistantAnswer({ summary: 'Клиент сомневается в цене', suggestedMessages: { soft: 'Понимаю вас…', sales: 'Давайте сравним…', short: 'Когда удобно созвон?' }, priorities: [], risks: [], nextActions: [], recommendation: '' })
  assert.ok(card.includes('🧠') && card.includes('AI-ассистент'))
  assert.ok(card.includes('Мягкий вариант:') && card.includes('Более продающий:') && card.includes('Короткий:'))
  assert.equal(renderAssistantAnswer({ summary: '', priorities: [], risks: [], nextActions: [], recommendation: '', suggestedMessages: { soft: '', sales: '', short: '' } }), '', 'empty answer → no card (caller falls back)')
})

// ── bot.js wiring + safety ───────────────────────────────────────────────────────────────
test('bot.js wires assistant BEFORE task/lead/note; reads only; no CRM write', () => {
  assert.ok(/async function maybeHandleAssistant\(message, chatId, text\)/.test(BOT_SRC))
  assert.ok(/name: 'assistant', run: \(\) => maybeHandleAssistant\([\s\S]*?name: 'task'[\s\S]*?name: 'lead'[\s\S]*?name: 'note'/.test(BOT_SRC), 'assistant runs before task/lead/note')
  const idx = BOT_SRC.indexOf('async function maybeHandleAssistant')
  const end = BOT_SRC.indexOf('async function maybeHandleTextToTask', idx)
  const slice = BOT_SRC.slice(idx, end)
  assert.ok(/\/telegram\/bot\/today/.test(slice) && /\/telegram\/bot\/clients\/search/.test(slice) && /\/telegram\/bot\/clients\/.*\/context/.test(slice), 'reads today + client search + client context')
  assert.ok(/\/telegram\/bot\/assistant/.test(slice), 'calls the AI assistant route')
  // the only POST is the AI analysis route — NEVER a CRM-write endpoint
  assert.ok(!/\/bot\/(leads|tasks|notes|parsed-leads|clients\/update|deals\/update)/.test(slice), 'no CRM write endpoints')
  assert.ok(/ASSIST_COPY\.replyCoachUnavailable/.test(slice), 'reply-coach has an honest failure fallback')
  // pure module: no network/crm/env; deterministic label is 📋 (not a fake 🧠) — verified via the
  // rendered cards above (renderDailyCard/renderRiskCard/renderClientStatusCard contain no 🧠).
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'aiAssistant.js'), 'utf8')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/\bcrm\s*\(/.test(src) && !/process\.env/.test(src))
  assert.ok(/ASSIST_LABEL\s*=\s*'📋/.test(src), 'deterministic label is 📋, not a fake 🧠')
})
