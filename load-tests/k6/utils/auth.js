// load-tests/k6/utils/auth.js
// Login helper. Credentials come from env vars only. Never hardcode credentials.
//
// Backend auth contract (do NOT change in this harness):
// - POST /api/auth/login with { email, password } sets an HTTP-only cookie `token`
//   and returns a JSON body without the raw token (see backend/src/controllers/auth.controller.ts).
// - GET /api/auth/me works either with the cookie OR with Authorization: Bearer <token>.
//
// k6 has a built-in cookie jar per VU. We rely on it for cookie-based auth.
// If the user provides AUTH_TOKEN via env (e.g. extracted out of band), we use Bearer.
//
// No signup, no forgot-password, no reset-password, no change-password.

import { API_BASE_URL, AUTH_TOKEN } from '../config.js'
import { postJson, getJson, checkResponse } from './http.js'

export function hasStaticToken() {
  return Boolean(AUTH_TOKEN && AUTH_TOKEN.length > 0)
}

export function hasLoginCredentials() {
  return Boolean(__ENV.LOADTEST_EMAIL && __ENV.LOADTEST_PASSWORD)
}

/**
 * Ensure VU has a usable session. Returns:
 *   { mode: 'bearer' | 'cookie' | 'none', token?: string }
 *
 * - If AUTH_TOKEN env is set: use bearer for every request (no login call).
 * - Else if LOADTEST_EMAIL + LOADTEST_PASSWORD are set: perform one POST /api/auth/login
 *   and rely on the per-VU cookie jar.
 * - Else: returns mode 'none'. Caller must skip auth-required scenarios.
 *
 * NEVER logs email or password.
 */
export function ensureSession() {
  if (hasStaticToken()) {
    return { mode: 'bearer', token: AUTH_TOKEN }
  }

  if (!hasLoginCredentials()) {
    return { mode: 'none' }
  }

  const res = postJson(`${API_BASE_URL}/auth/login`, {
    email: __ENV.LOADTEST_EMAIL,
    password: __ENV.LOADTEST_PASSWORD,
  }, { tags: { name: 'POST /api/auth/login' } })

  const ok = checkResponse(res, 'POST /api/auth/login', 200)
  if (!ok) {
    // Do NOT log body — would expose error envelope. Surface a generic, status-only error.
    throw new Error(`[loadtest-auth] login failed with status ${res.status}`)
  }

  return { mode: 'cookie' }
}

/**
 * Verify the session is alive against /api/auth/me. Returns true / false.
 * Defensive: do NOT throw if endpoint shape changes — return false instead.
 */
export function verifyMe() {
  const res = getJson(`${API_BASE_URL}/auth/me`, { tags: { name: 'GET /api/auth/me' } })
  return checkResponse(res, 'GET /api/auth/me', 200)
}

/**
 * Best-effort logout. Safe to skip in load runs.
 * The harness intentionally does NOT use it during VU iterations to avoid extra writes.
 */
export function logout() {
  return postJson(`${API_BASE_URL}/auth/logout`, {}, { tags: { name: 'POST /api/auth/logout' } })
}
