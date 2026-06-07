// load-tests/k6/scenarios/auth.js
// Group B — auth flow. Login + /api/auth/me. No signup, no forgot/reset, no change-password.

import { sleep } from 'k6'
import { ensureSession, hasLoginCredentials, hasStaticToken, verifyMe } from '../utils/auth.js'

/**
 * Login + me. Should be called once per VU iteration when the test wants to
 * exercise the auth path. If credentials are absent, the scenario aborts cleanly.
 */
export function authFlow() {
  const session = ensureSession()
  if (session.mode === 'none') {
    // No credentials configured — nothing to test here. Do NOT silently pass:
    // mark this iteration so the run report shows auth was skipped.
    return { skipped: true, reason: 'no credentials' }
  }

  // verify the session can read /api/auth/me. If this fails on a session that
  // just logged in, the scenario should surface it via the check counters.
  verifyMe()

  sleep(1)
  return { skipped: false }
}

export function canAuth() {
  return hasStaticToken() || hasLoginCredentials()
}
