// WEEKLY-REPORT-RESULT-RENDERING-1 — frontend-safe normalizer for the dashboard
// weekly_report insight content.
//
// The cached insight `content` can arrive as:
//   - an already-structured object { title, summary, highlights, risks, nextActions, metrics };
//   - a JSON STRING of that object (so it must be parsed, never shown raw);
//   - a double-encoded object whose `summary` field is itself the JSON report;
//   - a plain-text summary (from the backend plaintext fallback).
//
// This module turns any of those into a clean, render-ready shape. It NEVER
// throws (malformed JSON degrades to plain text), parses strings only via
// JSON.parse (no dynamic code execution), and NEVER returns raw JSON braces for
// parseable input. It surfaces only sanitized display fields — no provider
// payloads, prompts, or secrets are introduced.

import type { WeeklyReportContent } from '@/api/ai'

export interface NormalizedWeeklyReportMetric {
  label: string
  value: string
}

export interface NormalizedWeeklyReport {
  title: string
  summary: string
  highlights: string[]
  risks: string[]
  nextActions: string[]
  metrics: NormalizedWeeklyReportMetric[]
  // WEEKLY-REPORT-V2-PROMPT-QUALITY-1 — richer business sections. Backward-
  // compatible: V1 cached reports leave these empty/null and the widget falls
  // back to the V1 fields (highlights/risks/nextActions).
  opportunities: string[]
  followUpNeeded: string[]
  tomorrowActions: string[]
  weekActions: string[]
  /** 0–100 week activity score, or null when not present. */
  weekScore: number | null
  /** true when the report flagged insufficient data. */
  insufficientData: boolean
  /** Short safe note / disclaimer, or '' . */
  note: string
  /** true when at least one structured section (lists/metrics) is non-empty. */
  hasStructuredSections: boolean
}

const DEFAULT_TITLE = 'Еженедельный отчёт'
const MAX_SUMMARY = 4000
const MAX_ITEM = 400
const MAX_LIST = 12
const MAX_METRICS = 12

function asString(value: unknown, cap = MAX_SUMMARY): string {
  return typeof value === 'string' ? value.trim().slice(0, cap) : ''
}

function looksLikeJsonObject(text: string): boolean {
  const t = text.trim()
  return t.startsWith('{') && t.endsWith('}')
}

/** A list may be string[] or array of { title/label/name, text/value/description }. */
function asList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim()
      if (item && typeof item === 'object') {
        const o = item as Record<string, unknown>
        const head = asString(o.title ?? o.label ?? o.name, MAX_ITEM)
        const body = asString(o.text ?? o.value ?? o.description ?? o.detail, MAX_ITEM)
        return [head, body].filter(Boolean).join(' — ')
      }
      return ''
    })
    .filter((s) => s.length > 0)
    .slice(0, MAX_LIST)
    .map((s) => s.slice(0, MAX_ITEM))
}

/** metrics object → safe label/value badges. Nested objects/arrays are skipped (never JSON-dumped). */
function asMetrics(value: unknown): NormalizedWeeklyReportMetric[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  const out: NormalizedWeeklyReportMetric[] = []
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (raw == null || typeof raw === 'object') continue // primitives only — no JSON dumps
    out.push({ label: asString(key, 40), value: asString(String(raw), 60) })
    if (out.length >= MAX_METRICS) break
  }
  return out
}

/** First non-empty asList among aliases (V2/V1 keys). */
function firstList(...values: unknown[]): string[] {
  for (const v of values) {
    const list = asList(v)
    if (list.length > 0) return list
  }
  return []
}

/** Clamp an optional 0–100 score; null when absent/invalid. */
function asScore(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return null
  return Math.max(0, Math.min(100, Math.round(n)))
}

function fromObject(obj: Record<string, unknown>, depth: number): NormalizedWeeklyReport | null {
  // Double-encoded: the whole report serialized into `summary` (a JSON object string).
  if (depth < 3 && typeof obj.summary === 'string' && looksLikeJsonObject(obj.summary)) {
    const inner = normalizeWeeklyReportContent(obj.summary, undefined, depth + 1)
    if (inner) return inner
  }
  const title = asString(obj.title, 200) || DEFAULT_TITLE
  const summary = asString(obj.summary)
  const highlights = firstList(obj.highlights, obj.keyFindings)
  const risks = asList(obj.risks)
  // V2 business sections (empty for V1 cached reports → widget uses nextActions).
  const opportunities = asList(obj.opportunities)
  const followUpNeeded = firstList(obj.followUpNeeded, obj.forgottenClients)
  const tomorrowActions = asList(obj.tomorrowActions)
  const weekActions = asList(obj.weekActions)
  const nextActions = firstList(obj.nextActions, [...tomorrowActions, ...weekActions])
  const metrics = asMetrics(obj.metrics)
  const weekScore = asScore(obj.weekScore ?? obj.activityScore)
  const insufficientData = obj.insufficientData === true
  const note = asString(obj.note ?? obj.disclaimer, MAX_ITEM)
  const hasStructuredSections =
    highlights.length + risks.length + opportunities.length + followUpNeeded.length +
    tomorrowActions.length + weekActions.length + nextActions.length + metrics.length > 0 ||
    weekScore !== null
  if (!summary && !hasStructuredSections) return null
  return {
    title, summary, highlights, risks, nextActions, metrics,
    opportunities, followUpNeeded, tomorrowActions, weekActions, weekScore, insufficientData, note,
    hasStructuredSections,
  }
}

/**
 * Normalize weekly_report insight content into a render-ready report. Returns
 * null when there is nothing displayable. Never throws; never returns raw JSON.
 */
export function normalizeWeeklyReportContent(
  content: WeeklyReportContent | string | null | undefined,
  fallbackSummary?: string | null,
  depth = 0,
): NormalizedWeeklyReport | null {
  if (typeof content === 'string') {
    const trimmed = content.trim()
    if (trimmed && looksLikeJsonObject(trimmed)) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return fromObject(parsed as Record<string, unknown>, depth)
        }
      } catch {
        // malformed JSON → fall through and show the text (never crash)
      }
    }
    const summary = asString(trimmed) || asString(fallbackSummary)
    return summary ? plain(summary) : null
  }

  if (content && typeof content === 'object') {
    const fromObj = fromObject(content as unknown as Record<string, unknown>, depth)
    if (fromObj) return fromObj
  }

  const summary = asString(fallbackSummary)
  return summary ? plain(summary) : null
}

function plain(summary: string): NormalizedWeeklyReport {
  return {
    title: DEFAULT_TITLE, summary, highlights: [], risks: [], nextActions: [], metrics: [],
    opportunities: [], followUpNeeded: [], tomorrowActions: [], weekActions: [],
    weekScore: null, insufficientData: false, note: '', hasStructuredSections: false,
  }
}
