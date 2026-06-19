'use strict'

// PROPERTY-CREATE-DRAFT-1 — DETERMINISTIC (rules-based) parser that turns a free-text Telegram
// message into a `create_property` draft payload. NO provider / NO LLM / NO tokens / NO ledger —
// pure string logic, fully unit-testable. Mirrors textToTask.js / textToLead.js conventions and
// is an ADDITIVE module: it only matches an EXPLICIT "add object/property" request, so it never
// hijacks the existing lead / task / note / client / showing flows.
//
// NOTE: JS `\b` is ASCII-only and does NOT work around Cyrillic, so word boundaries use Unicode
// lookarounds `(?<![\p{L}])` / `(?![\p{L}])` with the `u` flag.

const { extractPropertyFormat, extractArea, formatBudget } = require('./textToLead')

// Explicit property-create trigger: a create verb + a property noun (allowing up to 2 filler
// words, e.g. "добавь новый объект"). Conservative so it never steals "Создай клиента …" (lead),
// "Создай задачу …" (task) or "заметка по объекту: …" (note).
const PROPERTY_CREATE_RE =
  /(?<![\p{L}])(?:добав|созда|внес|загруз|постав)\p{L}*(?:\s+\p{L}+){0,2}\s+(?:объект\p{L}*|квартир\p{L}*|студи\p{L}*|комнат\p{L}*|дом(?![\p{L}])|апартамент\p{L}*|недвижимост\p{L}*|помещени\p{L}*|таунхаус\p{L}*|коттедж\p{L}*)/iu

const RENT_RE = /(?<![\p{L}])(?:аренд\p{L}*|под\s+аренду|в\s+мес(?:яц)?|\/мес|сда(?:ть|ю|ча)|съём|съем)(?![\p{L}])/iu
const SALE_RE = /(?<![\p{L}])(?:продаж\p{L}*|продать|на\s+продажу|купить|покупк\p{L}*)(?![\p{L}])/iu
const RENT_PRICE_HINT_RE = /(?:в\s+мес(?:яц)?|\/\s*мес|руб\p{L}*\s*\/\s*мес)/iu

const DEAL_LABEL = { rent: 'Аренда', sale: 'Продажа' }

const CONDITION_RE =
  /(?<![\p{L}])(?:(?:хорош\p{L}*|отличн\p{L}*|свеж\p{L}*|дизайнерск\p{L}*|косметическ\p{L}*|чернов\p{L}*)\s+ремонт\p{L}*|ремонт\p{L}*\s+(?:хорош\p{L}*|отличн\p{L}*|свеж\p{L}*|дизайнерск\p{L}*|косметическ\p{L}*|чернов\p{L}*|евро\p{L}*)|евроремонт\p{L}*|без\s+ремонта|требует\s+ремонта)/iu

const FEATURE_PATTERNS = [
  [/(?<![\p{L}])метро(?![\p{L}])/iu, 'метро'],
  [/(?<![\p{L}])школ\p{L}*/iu, 'школы'],
  [/(?<![\p{L}])(?:детсад\p{L}*|садик\p{L}*|детский\s+сад\p{L}*)/iu, 'садик'],
  [/(?<![\p{L}])парк\p{L}*/iu, 'парк'],
  [/(?<![\p{L}])(?:балкон\p{L}*|лоджи\p{L}*)/iu, 'балкон'],
  [/(?<![\p{L}])мебел\p{L}*/iu, 'мебель'],
  [/(?<![\p{L}])парковк\p{L}*/iu, 'парковка'],
]

function detectDealType(text) {
  // Sale wins on an explicit sell/buy word; otherwise a rent signal (incl. a monthly price) → rent.
  if (SALE_RE.test(text)) return 'sale'
  if (RENT_RE.test(text)) return 'rent'
  return 'sale' // default: an "add object" with a lump-sum price is a sale listing
}

/** Area in m² ("64 м2", "34 квадрата", "82м", "45 кв.м"). Excludes "8 млн" (млн ≠ м). */
function extractAreaM2(text) {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:м²|м2|кв\.?\s*м(?![\p{L}])|квадрат\p{L}*|м(?![\p{L}]))/iu)
  if (!m) return null
  const v = parseFloat(m[1].replace(',', '.'))
  return Number.isFinite(v) ? v : null
}

/** Floor ("9 этаж", "этаж 9"). Returns a small integer or null. */
function extractFloor(text) {
  const m = text.match(/(?<![\p{L}\p{N}])(\d{1,2})\s*этаж\p{L}*|(?<![\p{L}])этаж\p{L}*\s*(\d{1,2})(?![\p{N}])/iu)
  if (!m) return null
  const n = parseInt(m[1] || m[2], 10)
  return Number.isFinite(n) ? n : null
}

/** Price in rubles + a display label. Handles "8.4 млн", "6 млн", "65к в месяц".
 * The leading boundary `(?<![\p{L}\p{N}])` stops a unit-less number embedded in a token (e.g. the
 * "2" in "м2") from being read as a price, and the tight number shape avoids merging across commas. */
function extractPrice(text, dealType) {
  const re = /(?<![\p{L}\p{N}])(\d[\d\s]*(?:[.,]\d+)?)\s*(млрд|млн|тысяч\p{L}*|тыс\.?|к(?![\p{L}])|k(?![\p{L}])|₽|руб\p{L}*)/giu
  let match
  while ((match = re.exec(text)) !== null) {
    const value = parseFloat(match[1].replace(/\s/g, '').replace(',', '.'))
    if (!Number.isFinite(value)) continue
    const unit = match[2].toLowerCase()
    let mult
    if (unit.startsWith('млрд')) mult = 1e9
    else if (unit.startsWith('млн')) mult = 1e6
    else if (unit.startsWith('тыс')) mult = 1e3
    else if (unit === 'к' || unit === 'k') {
      if (value < 10) continue // "2к" is rooms, not a price
      mult = 1e3
    } else mult = 1 // ₽ / руб
    const price = Math.round(value * mult)
    const period = dealType === 'rent' || RENT_PRICE_HINT_RE.test(text) ? 'month' : 'once'
    const base = formatBudget(price)
    return { price, priceLabel: period === 'month' ? `${base}/мес` : base, period }
  }
  return { price: null, priceLabel: null, period: null }
}

function extractCondition(text) {
  const m = text.match(CONDITION_RE)
  return m ? m[0].trim().replace(/\s{2,}/g, ' ') : null
}

function extractFeatures(text) {
  const out = []
  for (const [re, label] of FEATURE_PATTERNS) if (re.test(text) && !out.includes(label)) out.push(label)
  return out
}

// Words that look like a capitalized token but are NOT a district/address.
const LOCATION_STOPWORD_RE = /^(?:добав|созда|внес|загруз|постав|объект|квартир|студи|комнат|дом|апартамент|недвижимост|продаж|аренд|ремонт|этаж|цена|метро|школ)/iu

/** Location/district. Prefers the shared phrase extractor; falls back to a standalone capitalized
 *  district token between commas (e.g. "…, Аметьево, …") that isn't a trigger/format word. */
function extractPropertyLocation(text) {
  const phrase = extractArea(text)
  if (phrase) return phrase
  for (const seg of String(text).split(/[,;:]/)) {
    const s = seg.trim()
    if (/^[А-ЯЁ][а-яё]{2,24}$/.test(s) && !LOCATION_STOPWORD_RE.test(s)) return s
  }
  return null
}

/**
 * Parse a message into a create_property payload.
 * Returns null (not a property-create request) or { ok:true, intentType:'create_property', ... }.
 */
function parsePropertyText(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null
  if (!PROPERTY_CREATE_RE.test(raw)) return null

  const dealType = detectDealType(raw)
  const { rooms, propertyType } = extractPropertyFormat(raw)
  const area = extractAreaM2(raw)
  const { price, priceLabel, period } = extractPrice(raw, dealType)
  const floor = extractFloor(raw)
  const location = extractPropertyLocation(raw)
  const condition = extractCondition(raw)
  const features = extractFeatures(raw)

  // Category: a studio/room/house format implies the category; otherwise a roomed flat.
  let category = 'квартира'
  if (propertyType === 'студия') category = 'студия'
  else if (propertyType === 'комната') category = 'комната'
  else if (propertyType === 'дом') category = 'дом'
  else if (propertyType === 'коммерция') category = 'коммерция'

  const missingFields = []
  if (price == null) missingFields.push('цена')
  if (area == null) missingFields.push('площадь')
  if (!location) missingFields.push('адрес/район')
  if (rooms == null && category === 'квартира') missingFields.push('комнатность')

  // Confident when the deal type is clear AND at least two structured fields parsed.
  const structuredCount = [price != null, area != null, rooms != null, !!location, floor != null].filter(Boolean).length
  const confidence = structuredCount >= 2 ? 'high' : 'medium'

  return {
    ok: true,
    intentType: 'create_property',
    dealType,
    dealLabel: DEAL_LABEL[dealType],
    category,
    propertyType,
    rooms,
    area,
    price,
    priceLabel,
    pricePeriod: period,
    floor,
    location,
    condition,
    features,
    notes: raw.slice(0, 500),
    rawText: raw.slice(0, 500),
    missingFields,
    confidence,
  }
}

// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — loose, typo-tolerant detector for an "add object"
// message that the STRICT parser (parsePropertyText) could not handle. Used ONLY to decide whether to
// pay for an AI parse: it requires an explicit object/add cue (so it never steals a lead/task) AND at
// least one property metric (price/area/floor/rooms). Conservative on purpose.
const PROPERTY_AI_CUE_RE =
  /(?<![\p{L}])(?:об[ъь]?[еэ]?кт?\p{L}*|добав\p{L}*|внес\p{L}*|загруз\p{L}*|помещени\p{L}*|коммерц\p{L}*|комерц\p{L}*|недвиж\p{L}*|хата\b|двушк\p{L}*|однушк\p{L}*|тр[её]шк\p{L}*|студи\p{L}*|на\s+сдачу)/iu
const PROPERTY_AI_METRIC_RE =
  /(?<![\p{L}\p{N}])(?:\d[\d\s.,]*\s*(?:млн|млрд|тыс\.?|к(?![\p{L}])|₽|руб\p{L}*|м2|м²|кв\.?\s*м|метр\p{L}*|квадрат\p{L}*)|этаж\p{L}*|\d\s*комнат\p{L}*|\d\s*к(?![\p{L}]))/iu
// A lead (client wants property) must NOT be treated as an object-add.
const PROPERTY_AI_LEAD_GUARD_RE = /(?<![\p{L}])(?:клиент\p{L}*|хочет|ищет|нужн\p{L}*|подбер\p{L}*|сним(?:ет|у|ает)\p{L}*)/iu

function looksLikePropertyForAi(text) {
  const s = String(text || '')
  if (PROPERTY_AI_LEAD_GUARD_RE.test(s)) return false
  return PROPERTY_AI_CUE_RE.test(s) && PROPERTY_AI_METRIC_RE.test(s)
}

// TELEGRAM-PROPERTY-PRICE-FIX-FOLLOWUP-1 — parse a price the user typed to CORRECT a draft. Accepts
// the unit forms extractPrice handles (120к / 120 тыс / 12 млн / 120 000 ₽) AND a BARE number
// (120000 / "120 000") which extractPrice rejects. Returns the ruble amount, or null. Bare numbers
// must be ≥ 1000 to avoid reading a stray "120" (or rooms/area) as a price.
function parsePriceCorrection(text, dealType) {
  const withUnit = extractPrice(String(text || ''), dealType)
  if (withUnit && withUnit.price != null) return withUnit.price
  const m = String(text || '').match(/(?<![\p{L}\p{N}])(\d[\d\s]{2,})\s*(?:₽|р\.?|руб\p{L}*)?(?![\p{L}\p{N}])/u)
  if (m) {
    const n = parseInt(m[1].replace(/\s/g, ''), 10)
    if (Number.isFinite(n) && n >= 1000) return n
  }
  return null
}

module.exports = {
  parsePropertyText,
  looksLikePropertyForAi,
  parsePriceCorrection,
  // exported for tests
  detectDealType,
  extractAreaM2,
  extractFloor,
  extractPrice,
  extractCondition,
  extractFeatures,
  extractPropertyLocation,
}
