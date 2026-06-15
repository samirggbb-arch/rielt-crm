'use strict'

// AI-MULTI-INTENT-DRAFTS-1 — PURE multi-action detector. A single realtor message may
// contain several independent actions ("…хочет аренду до 85к. Завтра в 18:00 позвони ему.").
// This splits the message into sentence-level segments and classifies each one with the
// EXISTING deterministic parsers (no network, no provider, no side effects). It returns a
// per-segment action list ONLY when ≥2 segments map to DISTINCT, HIGH-confidence intents —
// a clear multi-action message. Otherwise it returns null and the caller runs the normal
// single-owner pipeline unchanged (zero regression for single-intent messages).
//
// Conservative by design: each intent requires a strong signal (lead → name+phone, task →
// trigger + concrete date/time, showing → date/time + client), so a single intent that
// merely spans two sentences does NOT falsely split into multiple drafts.

const { parseTextToTask } = require('./textToTask')
const { parseLeadText } = require('./textToLead')
const { parseShowingText } = require('./textToShowing')

const MIN_SEGMENT_LEN = 6

/** Classify ONE segment to a high-confidence actionable intent, or null. Pipeline order. */
function classifySegmentIntent(seg) {
  const s = String(seg || '').trim()
  if (s.length < MIN_SEGMENT_LEN) return null
  // Task: the strong multi-signal is a CONCRETE due date+time (parser only sets dueAt when
  // both are known) plus a title — not the trigger-word `confidence` flag.
  const task = parseTextToTask(s)
  if (task && !task.needsClarification && task.title && task.dueAt) return 'task'
  const lead = parseLeadText(s)
  if (lead && lead.fullName && lead.phone) return 'lead'
  const showing = parseShowingText(s)
  if (showing && showing.dueAt && showing.clientQuery) return 'showing'
  return null
}

/**
 * @returns {Array<{segment: string, intent: 'task'|'lead'|'showing'}>|null}
 *   the per-segment actions when the message is clearly multi-action; otherwise null.
 */
function detectMultiIntentSegments(text) {
  const segments = String(text || '')
    .split(/[.!?\n]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= MIN_SEGMENT_LEN)
  if (segments.length < 2) return null

  const found = []
  for (const seg of segments) {
    const intent = classifySegmentIntent(seg)
    if (intent) found.push({ segment: seg, intent })
  }
  const distinctTypes = new Set(found.map((f) => f.intent))
  // Require ≥2 actions AND ≥2 DISTINCT types — a genuine multi-action message, not a
  // single intent split across sentences (which yields ≤1 distinct high-confidence intent).
  return found.length >= 2 && distinctTypes.size >= 2 ? found : null
}

module.exports = { detectMultiIntentSegments, classifySegmentIntent, MIN_SEGMENT_LEN }
