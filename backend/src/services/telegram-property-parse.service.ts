// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — AI fallback for UNCLEAR/typo property-add messages
// the deterministic bot parser cannot handle. PURE module: no DB/network/secrets. It owns the prompt
// + strict server-side validation that normalizes the model output into the SAME draft shape the bot
// already renders/creates (so render + the confirm-gated create path are reused unchanged). The
// chatId→userId resolution, balance gate, provider call and ledger live in telegram.service.ts.

export type PropertyDealType = 'sale' | 'rent'
export type PropertyConfidence = 'high' | 'medium' | 'low'

// The bot draft shape (same keys parsePropertyText produces) + parserSource:'ai'.
export interface ParsedPropertyDraft {
  intentType: 'create_property'
  parserSource: 'ai'
  dealType: PropertyDealType
  dealLabel: string
  category: string // ru kind: квартира | студия | комната | дом | коммерция | участок
  propertyType: string | null // ru format label (e.g. "2-комн") — display only
  rooms: number | null
  area: number | null
  price: number | null
  priceLabel: string | null
  pricePeriod: 'month' | 'once' | null
  floor: number | null
  location: string | null
  condition: string | null
  features: string[]
  notes: string
  rawText: string
  missingFields: string[]
  warnings: string[]
  confidence: PropertyConfidence
}

const RU_CATEGORIES = new Set(['квартира', 'студия', 'комната', 'дом', 'коммерция', 'участок'])
const DEAL_LABEL: Record<PropertyDealType, string> = { sale: 'Продажа', rent: 'Аренда' }

export const PROPERTY_PARSE_SYSTEM_PROMPT = [
  'Ты — ассистент риелтора. Разбери сообщение об объекте недвижимости (возможно с опечатками) в строгий JSON.',
  'Не выдумывай данных, которых нет в тексте. Если поля нет — ставь null. Отвечай ТОЛЬКО строгим JSON без markdown, на русском.',
].join(' ')

export function buildPropertyParsePrompt(rawText: string): string {
  const text = String(rawText || '').slice(0, 600)
  return [
    `Сообщение: ${JSON.stringify(text)}`,
    '',
    'Верни строго такой JSON:',
    '{',
    '  "dealType": "sale" | "rent",            // продажа или аренда',
    '  "category": "квартира" | "студия" | "комната" | "дом" | "коммерция" | "участок",',
    '  "rooms": number | null,                  // число комнат',
    '  "area": number | null,                   // площадь в м²',
    '  "price": number | null,                  // цена в рублях (12 млн → 12000000, 80к → 80000)',
    '  "floor": number | null,',
    '  "location": string | null,               // район/адрес',
    '  "condition": string | null,              // состояние/ремонт',
    '  "features": string[],                     // особенности (метро, балкон, ...)',
    '  "confidence": "high" | "medium" | "low"',
    '}',
  ].join('\n')
}

// ── strict validation (never trust raw model JSON) ───────────────────────────────
function extractJsonObject(text: string): string {
  const t = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) return t
  return t.slice(start, end + 1)
}
function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}
function int(v: unknown): number | null {
  const n = num(v)
  return n != null && Number.isInteger(n) ? n : null
}
function str(v: unknown, max = 200): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
}
function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 60)).slice(0, 10)
}
function formatBudget(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(n) + ' ₽'
}

/**
 * Validate + normalize the model text into the canonical bot property-draft shape. Returns null when
 * the output is unparseable OR not a USEFUL property parse (caller → aiUsed=false → no charge). A
 * useful parse needs a deal type, a category, and at least one structured field (price/area/location).
 */
export function validateParsedProperty(rawText: string, sourceText = ''): ParsedPropertyDraft | null {
  let obj: unknown
  try {
    obj = JSON.parse(extractJsonObject(rawText))
  } catch {
    return null
  }
  if (!isPlainObject(obj)) return null

  const dealType: PropertyDealType = obj.dealType === 'rent' ? 'rent' : 'sale'
  let category = (str(obj.category) || '').toLowerCase()
  if (!RU_CATEGORIES.has(category)) category = 'квартира' // safe default
  const rooms = int(obj.rooms)
  const area = num(obj.area)
  const price = num(obj.price)
  const floor = int(obj.floor)
  const location = str(obj.location)
  const condition = str(obj.condition)
  const features = strArray(obj.features)
  const confidence: PropertyConfidence =
    obj.confidence === 'high' || obj.confidence === 'low' ? obj.confidence : 'medium'

  // A useful parse needs the deal/category AND at least one structured fact — otherwise no charge.
  const structuredCount = [price != null, area != null, rooms != null, !!location, floor != null].filter(Boolean).length
  if (structuredCount === 0) return null

  const pricePeriod = price != null ? (dealType === 'rent' ? 'month' : 'once') : null
  const priceLabel = price != null ? (pricePeriod === 'month' ? `${formatBudget(price)}/мес` : formatBudget(price)) : null

  const missingFields: string[] = []
  if (price == null) missingFields.push('цена')
  if (area == null) missingFields.push('площадь')
  if (!location) missingFields.push('адрес/район')
  if (rooms == null && category === 'квартира') missingFields.push('комнатность')

  const warnings: string[] = []
  // structuredCount < 2 → low confidence regardless of the model's self-report
  const finalConfidence: PropertyConfidence = structuredCount >= 2 ? confidence : 'low'
  if (finalConfidence === 'low') warnings.push('Низкая уверенность — проверьте поля.')

  // a ru format label for display (mirrors the deterministic parser)
  const propertyType =
    category === 'студия' ? 'студия'
      : category === 'комната' ? 'комната'
        : category === 'дом' ? 'дом'
          : category === 'коммерция' ? 'коммерция'
            : rooms != null ? `${rooms}-комн` : null

  return {
    intentType: 'create_property',
    parserSource: 'ai',
    dealType,
    dealLabel: DEAL_LABEL[dealType],
    category,
    propertyType,
    rooms,
    area,
    price,
    priceLabel,
    pricePeriod,
    floor,
    location,
    condition,
    features,
    notes: String(sourceText || '').slice(0, 500),
    rawText: String(sourceText || '').slice(0, 500),
    missingFields,
    warnings,
    confidence: finalConfidence,
  }
}
