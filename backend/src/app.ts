import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'
import { validateProductionEnv } from './config/env'
import { logger } from './utils/logger'
import { resolveFrontendDistPath } from './utils/frontend-dist'
import { errorMiddleware } from './middleware/error.middleware'
import { authMiddleware } from './middleware/auth.middleware'
import { requireVerifiedEmail } from './middleware/requireVerifiedEmail.middleware'
import { parseLoadTestBypassIps, isLoadTestBypassIp } from './utils/load-test-bypass'
import authRoutes from './routes/auth.routes'
import clientsRoutes from './routes/clients.routes'
import analyticsRoutes from './routes/analytics.routes'
import dealsRoutes from './routes/deals.routes'
import propertiesRoutes from './routes/properties.routes'
import settingsRoutes from './routes/settings.routes'
import adminRoutes from './routes/admin.routes'
import telegramRoutes from './routes/telegram.routes'
import avitoRoutes from './routes/avito.routes'
import tasksRoutes from './routes/tasks.routes'
import aiRoutes from './routes/ai.routes'
import { maybeStartAiRuntimeWorker, stopAiRuntimeWorker } from './services/ai-runtime'
import './scheduler'

dotenv.config()
validateProductionEnv()

const app = express()
// Trust the first proxy (Coolify/Nginx) so express-rate-limit reads the real
// client IP from X-Forwarded-For instead of throwing a ValidationError.
app.set('trust proxy', 1)

const PORT = process.env.PORT || 5000
const HOST = process.env.HOST || '127.0.0.1'

// ── Security headers ──────────────────────────────────────────────────────────
const extraOrigin = process.env.FRONTEND_URL
const aiGatewayOrigin = process.env.AI_GATEWAY_ORIGIN ?? "https://*.evometr.ru"
const connectSrc = ["'self'", aiGatewayOrigin]
if (extraOrigin && extraOrigin.startsWith('http')) {
  connectSrc.push(extraOrigin)
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://telegram.org"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc,
      fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}))

// ── CORS ─────────────────────────────────────────────────────────────────────
// Must be before all routes so preflight OPTIONS requests get the right headers.
// Project rule (AGENTS.md): dev branch → staging.evometr.ru; prod → comisio.ru.
// Safe defaults cover localhost + staging + production; deployment env extends
// the list via FRONTEND_URL (comma-separated). See backend/.env.example.
const allowedOrigins = [
  'https://staging.evometr.ru',
  'https://comisio.ru',
  'https://www.comisio.ru',
  'http://localhost:5173',
  'http://localhost:3000',
  ...(process.env.FRONTEND_URL || '').split(',').map((o) => o.trim()).filter(Boolean),
]

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
    } else {
      callback(new Error('Not allowed by CORS'))
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}))

// ── Cookie parser ─────────────────────────────────────────────────────────────
// Must be before all routes that use authMiddleware (reads req.cookies.token).
app.use(cookieParser())

// ── Body parser ───────────────────────────────────────────────────────────────
// 10mb accommodates property submit payloads containing base64 data-URL photos.
// PhotoUpload.tsx (data-URL-at-rest pattern) sends ~1.33MB per 1MB raw file
// (base64 +33%); typical property submit с 3-5 фото укладывается в 5-8MB.
// PROPERTY-PHOTO-SAVE-500-FIX-1 (BL-165) raised this from 2mb after owner
// browser smoke found save-with-photo → 500 "Внутренняя ошибка сервера"
// (PayloadTooLargeError caught by global error handler). Frontend MAX_MB=2 +
// MAX_PHOTOS=20 implies theoretical max ~53MB; relying on realistic usage
// (typical 1-5 photos). Future PROPERTY-PHOTO-STORAGE-BACKEND-1 (Supabase
// Storage / S3) removes this constraint by using CDN URLs instead of data URLs.
app.use(express.json({ limit: '10mb' }))

// ── Telegram routes — BEFORE rate limiter ─────────────────────────────────────
// Webhook POSTs come from Telegram servers; rate-limiting their IP would silently
// drop all incoming bot messages. Bot endpoints are self-authenticated via
// x-telegram-bot-secret / x-telegram-bot-api-secret-token headers.
// cookieParser and cors must already be registered above so authMiddleware works.
app.use('/api/telegram', telegramRoutes)

// ── Global rate limit ─────────────────────────────────────────────────────────
// 300/15min: SPA makes 3-5 requests per page load; 100 was too tight for normal usage.
//
// LOAD_TEST_BYPASS_IPS (default empty) exempts specific runner IPs from THIS limiter
// only — credential-stuffing protection (authLimiter) and upload-flood protection
// (uploadLimiter) are NEVER bypassed. See utils/load-test-bypass.ts.
const loadTestBypassIps = parseLoadTestBypassIps(process.env.LOAD_TEST_BYPASS_IPS)
if (loadTestBypassIps.size > 0) {
  logger.warn(
    `[rate-limit] LOAD_TEST_BYPASS_IPS active: ${loadTestBypassIps.size} IP(s) exempt from the global limiter. ` +
    `Auth + upload limiters unaffected. Unset after the load-test window.`,
  )
}
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { error: 'Слишком много запросов, попробуйте позже' },
  skip: (req) => isLoadTestBypassIp(req.ip, loadTestBypassIps),
}))

// ── Auth rate limit (stricter) ────────────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'Слишком много попыток входа, попробуйте через 15 минут' },
})
app.use('/api/auth/login', authLimiter)
app.use('/api/auth/signup', authLimiter)
app.use('/api/auth/telegram-miniapp', authLimiter)

// ── Verification resend rate limit (AUTH-EMAIL-VERIFICATION-1) ──────────────────
// Stricter than global; additive on top of the per-user cooldown enforced in the
// service. Abuse protection for the resend endpoint (email-send amplification).
const verificationResendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'Слишком много запросов на письмо, попробуйте позже' },
})
app.use('/api/auth/resend-verification', verificationResendLimiter)

// ── Password reset rate limit (AUTH-PASSWORD-RESET-AUDIT-AND-FIX-1) ─────────────
// Throttles forgot-password (email-send amplification) and reset-password (token
// submission). 5/15min per IP; additive on top of the global limiter.
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'Слишком много запросов на восстановление пароля, попробуйте позже' },
})
app.use('/api/auth/forgot-password', passwordResetLimiter)
app.use('/api/auth/reset-password', passwordResetLimiter)

// ── Upload rate limit (avatar / photos) ───────────────────────────────────────
// Separate counter, independent from global — allows up to 20 uploads per 15 min.
// Must be registered before the settings route handler.
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Слишком много загрузок, попробуйте позже' },
})
app.use('/api/settings/profile', uploadLimiter)

app.use('/api/auth', authRoutes)
// AUTH-EMAIL-VERIFICATION-1 — CRM/AI route groups are gated behind email verification
// when EMAIL_VERIFICATION_REQUIRED === 'true' (otherwise requireVerifiedEmail is a no-op).
// authMiddleware runs first to populate req.userId (the routers also auth per-route — a
// harmless second pass). Only fully-authenticated groups are gated; settings/avito/telegram
// are left as-is (avito/telegram expose public OAuth/webhook paths).
const verifiedGate = [authMiddleware, requireVerifiedEmail]
app.use('/api/clients', verifiedGate, clientsRoutes)
app.use('/api/analytics', verifiedGate, analyticsRoutes)
app.use('/api/deals', verifiedGate, dealsRoutes)
app.use('/api/properties', verifiedGate, propertiesRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/avito', avitoRoutes)
app.use('/api/tasks', verifiedGate, tasksRoutes)
app.use('/api/ai', verifiedGate, aiRoutes)

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), uptime: process.uptime() })
})

const frontend = resolveFrontendDistPath(__dirname)
logger.info(`Frontend dist: ${frontend.distPath} [source: ${frontend.source}]`)
logger.info(`Frontend index.html found: ${frontend.found}`)
if (!frontend.found) {
  logger.warn(`Checked candidates: ${frontend.checkedCandidates.join(', ')}`)
  if (process.env.SERVE_FRONTEND === 'true') {
    logger.error('SERVE_FRONTEND=true but no index.html found — aborting startup')
    process.exit(1)
  }
}

if (frontend.found) {
  // PROD-MINIAPP-WEBVIEW-PREMOUNT-CRASH-FIX-1 — cache discipline so the Telegram WebView
  // can never pin a stale app shell that references an old bundle:
  //   • HTML (index.html / any *.html): no-store → always revalidated, always current.
  //   • hashed assets (/assets/*): immutable long-cache → safe, content-addressed.
  app.use(
    express.static(frontend.distPath, {
      setHeaders: (res, filePath) => {
        if (/\.html$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'no-store, must-revalidate')
        } else if (/[\\/]assets[\\/]/.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        }
      },
    }),
  )
  app.get(/^(?!\/api).*/, (_req, res) => {
    // SPA fallback always serves index.html — never let the webview cache it.
    res.setHeader('Cache-Control', 'no-store, must-revalidate')
    res.sendFile(frontend.indexPath)
  })
}

// ── Global error handler ──────────────────────────────────────────────────────
// Formalised as a named middleware in
// `backend/src/middleware/error.middleware.ts` (GLOBAL-ERROR-MIDDLEWARE-1 /
// BL-192). Wire format byte-for-byte preserved:
//   500 { error: 'Внутренняя ошибка сервера' }
// Must be mounted LAST so it sees errors from every route + middleware.
app.use(errorMiddleware)

const server = app.listen(Number(PORT), HOST, () => {
  logger.info(`RieltCRM API running on http://${HOST}:${PORT}`)
})

server.keepAliveTimeout = 65_000

// ── AI Runtime worker (AI-RUNTIME-WORKER-BOOT-WIRING-1) — DEFAULT-OFF ──────────
// Start the in-process AI job worker ONLY when AI_RUNTIME_ENABLED +
// AI_RUNTIME_WORKER_ENABLED are both set. maybeStartAiRuntimeWorker() self-gates,
// logs the disabled state, and returns null when off — so this is inert by default
// (no polling / no claim / no provider call / no charge). The provider call and
// charging live in the runner/billing, never here. Wrapped defensively so a
// worker startup problem can never break HTTP boot.
try {
  maybeStartAiRuntimeWorker()
} catch (err) {
  logger.error('[ai-runtime] worker startup failed — continuing without the worker', err)
}

// ── Graceful shutdown ─────────────────────────────────────────────────────────
const shutdown = (signal: string) => {
  logger.info(`[${signal}] Shutting down gracefully...`)

  // Stop the AI Runtime worker first — clears its (unref'd) poll interval; a no-op
  // when the worker was never started (default-off).
  stopAiRuntimeWorker()

  server.close(() => {
    logger.info('HTTP server closed')
    process.exit(0)
  })

  setTimeout(() => {
    logger.warn('Forcing exit after timeout...')
    process.exit(1)
  }, 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT',  () => shutdown('SIGINT'))

export default app
