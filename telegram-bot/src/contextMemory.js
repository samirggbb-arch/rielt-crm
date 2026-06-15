'use strict'

// AI-CONTEXT-MEMORY-1 — deterministic SAME-MESSAGE context references. PURE: no network,
// no provider, no side effects. Detects whether a segment refers back to a client/deal
// established earlier in the SAME message ("позвони ему", "по нему", "по этой сделке",
// "туда же", …) so a follow-up action can inherit that context — only when the segment
// has no explicit entity of its own (the caller resolves an explicit name first).

const CONTEXT_REFERENCE_RE = new RegExp(
  '(?<![\\p{L}])(?:' +
    'ему|ей|ему\\s+же|ей\\s+же|' +            // позвони ЕМУ / ЕЙ (ЖЕ)
    'по\\s+нему|по\\s+ней|' +                  // ПО НЕМУ / ПО НЕЙ
    'этому\\s+клиент\\p{L}*|этому\\s+лид\\p{L}*|' + // ЭТОМУ КЛИЕНТУ / ЛИДУ
    'по\\s+этой\\s+сделке|' +                  // ПО ЭТОЙ СДЕЛКЕ
    'туда\\s+же|' +                            // покажи ТУДА ЖЕ
    'на\\s+тот\\s+же\\s+объект\\p{L}*|по\\s+тому\\s+же\\s+объект\\p{L}*' + // тот же объект
  ')(?![\\p{L}])',
  'iu',
)

/** True if the text contains a back-reference to a previously-mentioned client/deal/object. */
function hasContextReference(text) {
  return CONTEXT_REFERENCE_RE.test(String(text || ''))
}

module.exports = { hasContextReference, CONTEXT_REFERENCE_RE }
