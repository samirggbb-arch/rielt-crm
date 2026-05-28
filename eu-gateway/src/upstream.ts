const ANTHROPIC_BASE = 'https://api.anthropic.com'

interface ForwardResult {
  status: number
  body: unknown
  latencyMs: number
}

export async function forwardToAnthropic(
  path: string,
  rawBody: string,
  incomingHeaders: Record<string, string | string[] | undefined>,
  apiKey: string,
): Promise<ForwardResult> {
  const start = Date.now()

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version':
      (incomingHeaders['anthropic-version'] as string | undefined) ?? '2023-06-01',
  }

  const beta = incomingHeaders['anthropic-beta']
  if (beta) headers['anthropic-beta'] = beta as string

  const upstream = await fetch(`${ANTHROPIC_BASE}${path}`, {
    method: 'POST',
    headers,
    body: rawBody,
    signal: AbortSignal.timeout(20_000),
  })

  const body = await upstream.json()
  return { status: upstream.status, body, latencyMs: Date.now() - start }
}
