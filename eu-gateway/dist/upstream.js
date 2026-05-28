const ANTHROPIC_BASE = 'https://api.anthropic.com';
export async function forwardToAnthropic(path, rawBody, incomingHeaders, apiKey) {
    const start = Date.now();
    const headers = {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': incomingHeaders['anthropic-version'] ?? '2023-06-01',
    };
    const beta = incomingHeaders['anthropic-beta'];
    if (beta)
        headers['anthropic-beta'] = beta;
    const upstream = await fetch(`${ANTHROPIC_BASE}${path}`, {
        method: 'POST',
        headers,
        body: rawBody,
        signal: AbortSignal.timeout(20_000),
    });
    const body = await upstream.json();
    return { status: upstream.status, body, latencyMs: Date.now() - start };
}
