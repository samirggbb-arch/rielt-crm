// Env-driven, production-safe rate-limit bypass for staging load-test windows.
//
// Rules (enforced by backend/test/rate-limit-loadtest.contract.test.ts):
//   - LOAD_TEST_BYPASS_IPS is a comma-separated list of exact IPs. Default empty.
//   - When empty, behaviour is identical to today (no skip).
//   - Matching is exact only — no substring matching, no CIDR ranges.
//   - The bypass is applied ONLY to the global rate limiter, never to the auth or
//     upload limiters (credential-stuffing and upload-flood protection stay on).
//   - The bypass uses req.ip (normalized by Express trust-proxy), never raw
//     X-Forwarded-For headers.
//
// Set this in the staging deploy only during a load-test window, then unset.
// Never set in production unless owner explicitly approves and understands risk.

export function parseLoadTestBypassIps(raw: string | undefined): Set<string> {
  if (!raw || typeof raw !== 'string') return new Set()
  const out = new Set<string>()
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim()
    if (trimmed.length > 0) out.add(trimmed)
  }
  return out
}

export function isLoadTestBypassIp(
  ip: string | undefined,
  bypassSet: Set<string>,
): boolean {
  if (!bypassSet || bypassSet.size === 0) return false
  if (!ip || typeof ip !== 'string') return false
  return bypassSet.has(ip)
}
