'use strict'

// PROPERTY-CREATE-DRAFT-1 — rendering + safe callbacks for the property (object) create draft.
// PURE module: no network/provider/env/secrets. The draft is confirm-gated; the actual CRM write
// is NOT wired yet (no bot-side property-create endpoint exists), so the confirm handler in bot.js
// returns an honest "подключим следующим шагом" message — it NEVER fakes a successful creation.

const PROPERTY_CALLBACK_NS = 'prop'
const PROPERTY_ACTIONS = ['create', 'edit', 'cancel']

// Honest message shown on ✅ Создать объект until a bot-side property-create endpoint lands.
const PROPERTY_CREATE_UNSUPPORTED =
  'Создание объекта из Telegram подключим следующим шагом — черновик уже разобран.'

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
  lines.push('', 'Проверьте черновик и подтвердите ниже.')
  return lines.join('\n')
}

module.exports = {
  PROPERTY_CALLBACK_NS,
  PROPERTY_ACTIONS,
  PROPERTY_CREATE_UNSUPPORTED,
  buildPropertyCallback,
  parsePropertyCallback,
  propertyDraftKeyboard,
  renderPropertyCard,
}
