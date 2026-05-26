import express, { type Request, type Response, type NextFunction } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
import { validateProductionEnv } from './config/env'
import { logger } from './utils/logger'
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
const connectSrc = [
  "'self'",
  "https://*.evometr.ru",
]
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
const allowedOrigins = [
  'https://test.evometr.ru',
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
app.use(express.json({ limit: '2mb' }))

// ── Telegram routes — BEFORE rate limiter ─────────────────────────────────────
// Webhook POSTs come from Telegram servers; rate-limiting their IP would silently
// drop all incoming bot messages. Bot endpoints are self-authenticated via
// x-telegram-bot-secret / x-telegram-bot-api-secret-token headers.
// cookieParser and cors must already be registered above so authMiddleware works.
app.use('/api/telegram', telegramRoutes)

// ── Global rate limit ─────────────────────────────────────────────────────────
// 300/15min: SPA makes 3-5 requests per page load; 100 was too tight for normal usage
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { error: 'Слишком много запросов, попробуйте позже' },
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
app.use('/api/clients', clientsRoutes)
app.use('/api/analytics', analyticsRoutes)
app.use('/api/deals', dealsRoutes)
app.use('/api/properties', propertiesRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/avito', avitoRoutes)
app.use('/api/tasks', tasksRoutes)
app.use('/api/ai', aiRoutes)

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), uptime: process.uptime() })
})

// __dirname depth varies by layout:
//   ts-node dev  : .../backend/src          → ../../frontend/dist
//   prod dist/   : /app/backend/dist        → ../../frontend/dist
//   prod dist/src: /app/backend/dist/src    → ../../../frontend/dist
const frontendDistPath = (
  ['../../../frontend/dist', '../../frontend/dist']
    .map((rel) => path.resolve(__dirname, rel))
    .find((p) => fs.existsSync(path.join(p, 'index.html')))
) ?? path.resolve(__dirname, '../../frontend/dist')
const frontendIndexPath = path.join(frontendDistPath, 'index.html')
logger.info(`Frontend dist path: ${frontendDistPath}`)
logger.info(`Index exists: ${fs.existsSync(frontendIndexPath)}`)

if (fs.existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistPath))
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(frontendIndexPath)
  })
}

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  logger.error({
    message: err.message,
    stack: err.stack,
    url: req.url,
    method: req.method,
  })
  res.status(500).json({ error: 'Внутренняя ошибка сервера' })
})

const server = app.listen(Number(PORT), HOST, () => {
  logger.info(`RieltCRM API running on http://${HOST}:${PORT}`)
})

server.keepAliveTimeout = 65_000

// ── Graceful shutdown ─────────────────────────────────────────────────────────
const shutdown = (signal: string) => {
  logger.info(`[${signal}] Shutting down gracefully...`)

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
