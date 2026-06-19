'use strict'

// PROPERTY-CREATE-DRAFT-1 / TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — rendering + safe callbacks for the
// property (object) create draft. PURE module: no network/provider/env/secrets. The draft is
// confirm-gated; the actual CRM write happens in the backend ONLY after the user taps ✅ Создать
// объект (bot.js → POST /telegram/bot/parsed-properties). This module owns the honest outcome copy
// (success / validation / access / not-deployed / server error) — it NEVER fakes a successful write.

const { formatBudget } = require('./textToLead') // pure formatter, no network/env

const PROPERTY_CALLBACK_NS = 'prop'
// TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — rentok / tosale / fixprice resolve a suspicious rent price.
const PROPERTY_ACTIONS = ['create', 'edit', 'cancel', 'rentok', 'tosale', 'fixprice']

// Rent monthly-price sanity thresholds (RUB/month). A rent draft at/above `high` is flagged for
// confirmation; `veryHigh` is "very high" (stronger wording). Sale is never flagged.
const RENT_PRICE_SANITY_LIMITS = { high: 1_000_000, veryHigh: 5_000_000 }

function isCommercialDraft(draft) {
  const p = draft || {}
  return p.category === 'коммерция' || p.propertyType === 'commercial' || p.propertyType === 'коммерция'
}

/** 'very_high' | 'high' | null — only for rent drafts with a parsed monthly price. */
function rentPriceSanityLevel(draft) {
  const p = draft || {}
  if (p.dealType !== 'rent' || typeof p.price !== 'number' || !Number.isFinite(p.price)) return null
  if (p.price >= RENT_PRICE_SANITY_LIMITS.veryHigh) return 'very_high'
  if (p.price >= RENT_PRICE_SANITY_LIMITS.high) return 'high'
  return null
}

/**
 * Returns a NEW draft annotated with rent-price sanity flags. A suspicious rent price sets
 * rentPriceNeedsConfirmation:true (unless already rentPriceConfirmed) so the create tap is gated.
 * Pure — never writes anything.
 */
function applyRentSanity(draft) {
  const d = { ...(draft || {}) }
  const level = rentPriceSanityLevel(d)
  if (level && !d.rentPriceConfirmed) {
    d.rentSanityLevel = level
    d.rentPriceNeedsConfirmation = true
    d.sanityWarnings = ['rent_price_high']
  } else {
    d.rentSanityLevel = level || null
    d.rentPriceNeedsConfirmation = false
    d.sanityWarnings = []
  }
  return d
}

/** Convert a draft to a SALE listing (clears the rent suffix + rent sanity flags). Pure. */
function convertDraftToSale(draft) {
  const d = { ...(draft || {}) }
  d.dealType = 'sale'
  d.dealLabel = 'Продажа'
  d.pricePeriod = 'once'
  if (typeof d.price === 'number') d.priceLabel = formatBudget(d.price)
  d.rentPriceNeedsConfirmation = false
  d.rentPriceConfirmed = false
  d.rentSanityLevel = null
  d.sanityWarnings = []
  return d
}

/** Patch a draft's price (keeps deal type) and re-run sanity. Pure. */
function patchDraftPrice(draft, newPrice) {
  const d = { ...(draft || {}) }
  d.price = newPrice
  d.priceLabel = d.dealType === 'rent' ? `${formatBudget(newPrice)}/мес` : formatBudget(newPrice)
  d.rentPriceConfirmed = false // a new price must pass sanity again
  return applyRentSanity(d)
}

/** Confirm the rent price is intentional → unlock the normal confirm flow. Pure. */
function confirmRentPrice(draft) {
  const d = { ...(draft || {}) }
  d.rentPriceConfirmed = true
  d.rentPriceNeedsConfirmation = false
  d.sanityWarnings = []
  return d
}

const RENT_SANITY_HEADER = '⚠️ <b>Проверьте цену аренды</b>'

/** The ⚠️ warning block shown beneath a suspicious rent draft. Commercial rent gets softer wording. */
function renderRentSanityWarning(draft) {
  const p = draft || {}
  const priceLabel = p.priceLabel || (typeof p.price === 'number' ? `${formatBudget(p.price)}/мес` : '—')
  const lines = [RENT_SANITY_HEADER, `Вы указали ${priceLabel}. Это точно аренда?`]
  if (isCommercialDraft(p)) {
    lines.push('Для коммерции такая аренда возможна, но подтвердите, что это аренда в месяц.')
  } else if (typeof p.price === 'number') {
    const saleHint = formatBudget(p.price)
    const rentHint = formatBudget(Math.round(p.price / 100))
    lines.push(`Возможно, вы имели в виду продажу за ${saleHint} или аренду за ${rentHint}/мес.`)
  }
  return lines.join('\n')
}

/** ✅ Да, аренда верная / 🏷 Это продажа / ✏️ Исправить цену / ❌ Отмена. */
function rentSanityKeyboard(key) {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: '✅ Да, аренда верная', callback_data: buildPropertyCallback('rentok', key) }],
        [{ text: '🏷 Это продажа', callback_data: buildPropertyCallback('tosale', key) }],
        [
          { text: '✏️ Исправить цену', callback_data: buildPropertyCallback('fixprice', key) },
          { text: '❌ Отмена', callback_data: buildPropertyCallback('cancel', key) },
        ],
      ],
    },
  }
}

// Canonical missing-field keys (from the backend) → user-facing Russian labels.
const PROPERTY_FIELD_LABELS = {
  address: 'адрес/район',
  price: 'цена',
  propertytype: 'тип объекта',
  listingcategory: 'категория',
}

// Honest outcome copy for the confirmed-create flow. Success is rendered from the created object.
const PROPERTY_CREATE_COPY = {
  notLinked: '⚠️ Этот чат не привязан к CRM. Объект не создан. Привяжите аккаунт и попробуйте снова.',
  accessError: '⚠️ Ошибка доступа к CRM. Объект не создан, черновик сохранён.',
  notDeployed: '⚠️ Создание объектов ещё не подключено на сервере. Черновик сохранён.',
  serverError: '⚠️ Не удалось создать объект из-за ошибки сервера. Черновик сохранён, попробуйте ещё раз.',
}

/** "Не хватает: …" message for a structured validation failure; the draft is kept. */
function propertyValidationMessage(missingFields) {
  const labels = (Array.isArray(missingFields) ? missingFields : [])
    .map((f) => PROPERTY_FIELD_LABELS[String(f).toLowerCase()] || String(f))
  const tail = labels.length ? `: ${labels.join(', ')}` : ''
  return `Не хватает данных для создания объекта${tail}. Дополните черновик и подтвердите снова.`
}

// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — human-readable RU labels for the success card so
// the user never sees raw internal values (residential/rent/commercial/apartment/house/land).
function dealLabelFromInternal(listingCategory, propertyType) {
  if (listingCategory === 'rent') return 'Аренда'
  if (listingCategory === 'commercial' || propertyType === 'commercial') return 'Коммерция'
  return 'Продажа' // residential sale (apartment/house/land)
}
function propertyTypeLabelFromInternal(propertyType) {
  switch (propertyType) {
    case 'apartment': return 'квартира'
    case 'house': return 'дом'
    case 'land': return 'участок'
    case 'commercial': return 'коммерция'
    default: return null
  }
}

/** Success card for a created object — RU human labels only (id + title; link if the backend returns one). */
function renderPropertyCreated(property) {
  const p = property || {}
  const lines = ['✅ <b>Объект создан</b>', '']
  if (p.title || p.address) lines.push(`${p.title || p.address}`)
  lines.push(`Сделка: ${dealLabelFromInternal(p.listingCategory, p.propertyType)}`)
  const typeLabel = propertyTypeLabelFromInternal(p.propertyType)
  if (typeLabel) lines.push(`Тип: ${typeLabel}`)
  if (p.price) lines.push(`Цена: ${p.price}`)
  if (p.id) lines.push(`ID: ${p.id}`)
  if (p.url) lines.push(p.url)
  return lines.join('\n')
}

// AI property-parse outcome copy (honest; a failure NEVER fakes a 🧠 draft — success renders a card).
const PROPERTY_PARSE_COPY = {
  insufficientCredits: '🪙 Недостаточно AI-коинов для ИИ-разбора объекта. Пополните баланс и попробуйте снова.',
  cannotUnderstand: '⚠️ Не удалось распознать объект из сообщения. Уточните формат, площадь, цену и район и попробуйте снова.',
  notLinked: '⚠️ Этот чат не привязан к CRM. Привяжите аккаунт и попробуйте снова.',
  notDeployed: '⚠️ ИИ-разбор объектов ещё не подключён на сервере. Попробуйте описать объект точнее.',
  accessError: '⚠️ Ошибка доступа к ИИ-разбору объектов. Попробуйте позже.',
  serverError: '⚠️ Не удалось разобрать объект из-за ошибки сервера. Попробуйте ещё раз позже.',
}

/**
 * Pick the honest failure message for an AI property-parse attempt. `resp` is the backend JSON (when
 * reached), `err` the thrown request error (with `.status`). NEVER renders a 🧠 draft — success is
 * handled by the caller rendering the returned draft via renderPropertyCard.
 */
function messageFromPropertyParseOutcome(resp, err) {
  if (err) {
    if (err.status === 404) return PROPERTY_PARSE_COPY.notDeployed
    if (err.status === 401 || err.status === 403) return PROPERTY_PARSE_COPY.accessError
    return PROPERTY_PARSE_COPY.serverError // 5xx / network
  }
  if (resp && resp.code === 'insufficient_credits') return PROPERTY_PARSE_COPY.insufficientCredits
  if (resp && resp.code === 'not_linked') return PROPERTY_PARSE_COPY.notLinked
  if (resp && (resp.code === 'invalid_ai_response' || resp.code === 'provider_unavailable')) return PROPERTY_PARSE_COPY.cannotUnderstand
  return PROPERTY_PARSE_COPY.serverError
}

/**
 * Map the confirmed-create outcome to a user message. `resp` is the backend JSON (when the request
 * reached the server); `err` is the thrown request error (with `.status` for HTTP failures, absent
 * for network errors). NEVER fabricates success — only resp.ok===true renders the created card.
 */
function messageFromPropertyCreateOutcome(resp, err) {
  if (err) {
    if (err.status === 404) return PROPERTY_CREATE_COPY.notDeployed
    if (err.status === 401 || err.status === 403) return PROPERTY_CREATE_COPY.accessError
    return PROPERTY_CREATE_COPY.serverError // 5xx / network (no status)
  }
  if (resp && resp.ok === true && resp.property) return renderPropertyCreated(resp.property)
  if (resp && resp.code === 'not_linked') return PROPERTY_CREATE_COPY.notLinked
  if (resp && resp.code === 'validation_failed') return propertyValidationMessage(resp.missingFields)
  return PROPERTY_CREATE_COPY.serverError // unexpected shape → honest, no fake success
}

function buildPropertyCallback(action, key) {
  if (!PROPERTY_ACTIONS.includes(action)) throw new Error(`bad property action: ${action}`)
  const data = `${PROPERTY_CALLBACK_NS}:${action}:${key}`
  if (Buffer.byteLength(data, 'utf8') > 64) throw new Error('property callback_data exceeds 64 bytes')
  return data
}

/** Safely parse `prop:<action>:<key>`. Returns null for anything unexpected. */
function parsePropertyCallback(data) {
  if (typeof data !== 'string') return null
  const parts = data.split(':')
  if (parts.length !== 3) return null
  const [ns, action, key] = parts
  if (ns !== PROPERTY_CALLBACK_NS) return null
  if (!PROPERTY_ACTIONS.includes(action)) return null
  if (!key || !/^[A-Za-z0-9_-]{1,48}$/.test(key)) return null
  return { ns, action, key }
}

/** ✅ Создать объект / ✏️ Изменить / ❌ Отмена. */
function propertyDraftKeyboard(key) {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: '✅ Создать объект', callback_data: buildPropertyCallback('create', key) }],
        [
          { text: '✏️ Изменить', callback_data: buildPropertyCallback('edit', key) },
          { text: '❌ Отмена', callback_data: buildPropertyCallback('cancel', key) },
        ],
      ],
    },
  }
}

/**
 * Render the property draft card. Deterministic parse → "⚡ Быстрый разбор объекта". A "🧠 ИИ-анализ
 * объекта" label is used ONLY when a real AI pass produced the draft (parserSource === 'ai'); this
 * deterministic module never fakes it.
 */
function renderPropertyCard(parsed) {
  const p = parsed || {}
  const label = p.parserSource === 'ai' ? '🧠 <b>ИИ-анализ объекта</b>' : '⚡ <b>Быстрый разбор объекта</b>'
  const lines = [label, '']
  lines.push(`Сделка: ${p.dealLabel || (p.dealType === 'rent' ? 'Аренда' : 'Продажа')}`)
  if (p.category) lines.push(`Тип: ${p.category}`)
  if (p.propertyType) lines.push(`Формат: ${p.propertyType}`)
  else if (p.rooms != null) lines.push(`Комнат: ${p.rooms}`)
  if (p.area != null) lines.push(`Площадь: ${p.area} м²`)
  if (p.priceLabel) lines.push(`Цена: ${p.priceLabel}`)
  if (p.location) lines.push(`Локация: ${p.location}`)
  if (p.floor != null) lines.push(`Этаж: ${p.floor}`)
  if (p.condition) lines.push(`Состояние: ${p.condition}`)
  if (p.features && p.features.length) lines.push(`Особенности: ${p.features.join(', ')}`)
  if (p.missingFields && p.missingFields.length) {
    lines.push('', `Не хватает: ${p.missingFields.join(', ')}`)
  }
  // TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — surface a suspicious rent price inline so the user never
  // sees a confidently-presented absurd "12 000 000 ₽/мес" without a guard.
  if (p.rentPriceNeedsConfirmation && !p.rentPriceConfirmed) {
    lines.push('', renderRentSanityWarning(p))
    return lines.join('\n')
  }
  lines.push('', 'Проверьте черновик и подтвердите ниже.')
  return lines.join('\n')
}

module.exports = {
  PROPERTY_CALLBACK_NS,
  PROPERTY_ACTIONS,
  PROPERTY_CREATE_COPY,
  PROPERTY_FIELD_LABELS,
  PROPERTY_PARSE_COPY,
  RENT_PRICE_SANITY_LIMITS,
  buildPropertyCallback,
  parsePropertyCallback,
  propertyDraftKeyboard,
  renderPropertyCard,
  renderPropertyCreated,
  propertyValidationMessage,
  messageFromPropertyCreateOutcome,
  messageFromPropertyParseOutcome,
  dealLabelFromInternal,
  propertyTypeLabelFromInternal,
  rentPriceSanityLevel,
  isCommercialDraft,
  applyRentSanity,
  convertDraftToSale,
  patchDraftPrice,
  confirmRentPrice,
  renderRentSanityWarning,
  rentSanityKeyboard,
}
