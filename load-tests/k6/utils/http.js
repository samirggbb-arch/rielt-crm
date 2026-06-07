// load-tests/k6/utils/http.js
// Safe wrappers around k6/http. No credentials are ever logged. No secrets are returned.

import http from 'k6/http'
import { check } from 'k6'
import { AUTH_TOKEN } from '../config.js'

const DEFAULT_TIMEOUT = '30s'

function authHeaders(token) {
  const t = token || AUTH_TOKEN
  return t ? { Authorization: `Bearer ${t}` } : {}
}

function jsonHeaders(token) {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...authHeaders(token),
  }
}

function htmlHeaders() {
  return {
    Accept: 'text/html,application/xhtml+xml,*/*',
  }
}

export function getJson(url, opts = {}) {
  return http.get(url, {
    headers: jsonHeaders(opts.token),
    timeout: opts.timeout || DEFAULT_TIMEOUT,
    tags: opts.tags || {},
  })
}

export function getHtml(url, opts = {}) {
  return http.get(url, {
    headers: htmlHeaders(),
    timeout: opts.timeout || DEFAULT_TIMEOUT,
    tags: opts.tags || {},
  })
}

export function postJson(url, body, opts = {}) {
  return http.post(url, JSON.stringify(body || {}), {
    headers: jsonHeaders(opts.token),
    timeout: opts.timeout || DEFAULT_TIMEOUT,
    tags: opts.tags || {},
  })
}

export function patchJson(url, body, opts = {}) {
  return http.patch(url, JSON.stringify(body || {}), {
    headers: jsonHeaders(opts.token),
    timeout: opts.timeout || DEFAULT_TIMEOUT,
    tags: opts.tags || {},
  })
}

/**
 * deleteJson is intentionally avoided in this harness — destructive ops are not part
 * of the load-test programme. Kept here as a deliberate stub that throws.
 */
export function deleteJson() {
  throw new Error(
    '[loadtest-safety] DELETE is not enabled in this harness. ' +
    'Destructive ops are out of scope; see backend-load-test-plan-1.md §9.',
  )
}

/**
 * Safe JSON parse — returns null on failure rather than throwing inside a VU iteration.
 */
export function parseJson(res) {
  try {
    return res && res.body ? JSON.parse(res.body) : null
  } catch (_e) {
    return null
  }
}

/**
 * Standard response check. Use as `checkResponse(res, 'GET /api/health', 200)`.
 * Never logs the response body — body may contain user data on protected endpoints.
 */
export function checkResponse(res, label, expectedStatus = 200) {
  return check(res, {
    [`${label} status is ${expectedStatus}`]: (r) => r.status === expectedStatus,
    [`${label} no 5xx`]: (r) => r.status < 500,
  })
}

/**
 * Multi-status check (e.g. accept 200 OR 204).
 */
export function checkResponseIn(res, label, allowedStatuses) {
  return check(res, {
    [`${label} status in [${allowedStatuses.join(',')}]`]: (r) => allowedStatuses.includes(r.status),
    [`${label} no 5xx`]: (r) => r.status < 500,
  })
}

/**
 * Lightweight error summary helper — emit only counts + status code, never bodies.
 * Returns a small object useful for k6 setup/teardown logs.
 */
export function summarizeError(res, label) {
  if (!res) return { label, status: 0, ok: false }
  return {
    label,
    status: res.status,
    ok: res.status >= 200 && res.status < 400,
    duration_ms: Math.round(res.timings ? res.timings.duration : 0),
  }
}
