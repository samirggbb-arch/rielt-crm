import Fastify from 'fastify';
import { verifySignature, isTimestampFresh, toBodyString } from './hmac.js';
import { forwardToAnthropic } from './upstream.js';
import { logger } from './logger.js';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const GATEWAY_SHARED_SECRET = process.env.GATEWAY_SHARED_SECRET;
const PORT = Number(process.env.PORT ?? 3100);
const MAX_RPS = Number(process.env.MAX_RPS ?? 20);
const TIMESTAMP_TOLERANCE_SEC = Number(process.env.TIMESTAMP_TOLERANCE_SEC ?? 300);
if (!ANTHROPIC_API_KEY || !GATEWAY_SHARED_SECRET) {
    process.stderr.write('ANTHROPIC_API_KEY and GATEWAY_SHARED_SECRET are required\n');
    process.exit(1);
}
const app = Fastify({ logger: false });
// Rate limiter — simple token bucket per second window
let requestCount = 0;
let windowStart = Date.now();
function checkRateLimit() {
    const now = Date.now();
    if (now - windowStart > 1_000) {
        requestCount = 0;
        windowStart = now;
    }
    requestCount++;
    return requestCount <= MAX_RPS;
}
// Raw body parser — must parse as string to compute HMAC over exact wire bytes
app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    done(null, body);
});
app.post('/anthropic/*', async (req, reply) => {
    const ip = req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'unknown';
    const path = req.url.replace(/^\/anthropic/, '');
    const start = Date.now();
    if (!checkRateLimit()) {
        logger.warn({ msg: 'rate limit exceeded', ip: String(ip) });
        return reply.status(429).send({ error: 'Rate limit exceeded' });
    }
    const timestamp = req.headers['x-gateway-timestamp'];
    const sig = req.headers['x-gateway-signature'];
    if (!isTimestampFresh(timestamp, TIMESTAMP_TOLERANCE_SEC)) {
        logger.warn({ msg: 'missing or stale timestamp', ip: String(ip) });
        return reply.status(401).send({ error: 'Request timestamp missing or expired' });
    }
    // Derive the canonical body string regardless of whether Fastify gave us a raw
    // string (parseAs:'string' parser) or a parsed object (default JSON parser).
    // The backend signs the exact JSON string it serializes, so we must verify
    // against that same string — never against a JS object or re-serialized form.
    const bodyStr = toBodyString(req.body);
    if (!verifySignature(timestamp, bodyStr, sig, GATEWAY_SHARED_SECRET)) {
        logger.warn({ msg: 'invalid gateway signature', ip: String(ip) });
        return reply.status(401).send({ error: 'Invalid gateway signature' });
    }
    try {
        const { status, body, latencyMs } = await forwardToAnthropic(path, bodyStr, req.headers, ANTHROPIC_API_KEY);
        logger.info({
            method: 'POST',
            path,
            status,
            latencyMs,
            ip: String(ip),
        });
        return reply.status(status).send(body);
    }
    catch (err) {
        const latencyMs = Date.now() - start;
        const isTimeout = err instanceof Error && err.name === 'TimeoutError';
        const errorCategory = isTimeout ? 'upstream_timeout' : 'upstream_error';
        logger.error({
            method: 'POST',
            path,
            status: 502,
            latencyMs,
            ip: String(ip),
            errorCategory,
        });
        return reply.status(502).send({ error: 'Upstream error' });
    }
});
app.get('/health', async (_req, reply) => {
    return reply.send({ status: 'ok', ts: new Date().toISOString() });
});
try {
    await app.listen({ port: PORT, host: '0.0.0.0' });
    logger.info({ msg: `EU AI Gateway listening on port ${PORT}` });
}
catch (err) {
    process.stderr.write(`Failed to start: ${err}\n`);
    process.exit(1);
}
