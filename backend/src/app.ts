import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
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

dotenv.config()

const app = express()
const PORT = process.env.PORT || 5000
const HOST = process.env.HOST || '127.0.0.1'

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
      return
    }
    callback(new Error('CORS_ORIGIN_DENIED'))
  },
  credentials: true,
}))
app.use(express.json())

app.use('/api/auth', authRoutes)
app.use('/api/clients', clientsRoutes)
app.use('/api/analytics', analyticsRoutes)
app.use('/api/deals', dealsRoutes)
app.use('/api/properties', propertiesRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/telegram', telegramRoutes)
app.use('/api/avito', avitoRoutes)
app.use('/api/tasks', tasksRoutes)

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.get('/api/admin/debug', (_req, res) => {
  const raw = process.env.ADMIN_EMAILS ?? ''
  res.json({
    adminEmailsEnv: raw,
    adminEmailsParsed: raw.split(',').map((e) => e.trim()).filter(Boolean),
    nodeEnv: process.env.NODE_ENV,
  })
})

const frontendDistPath = path.resolve(__dirname, '../../frontend/dist')
const frontendIndexPath = path.join(frontendDistPath, 'index.html')
console.log('Frontend dist path:', frontendDistPath)
console.log('Index exists:', fs.existsSync(frontendIndexPath))

if (fs.existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistPath))

  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(frontendIndexPath)
  })
}

const server = app.listen(Number(PORT), HOST, () => {
  console.log(`RieltCRM API running on http://${HOST}:${PORT}`)
})

server.keepAliveTimeout = 65_000

export default app
