import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { authMiddleware } from '../middleware/auth.middleware'
import * as aiController from '../controllers/ai.controller'
import * as aiJobsController from '../controllers/ai-jobs.controller'
import * as aiInsightsController from '../controllers/ai-insights.controller'

const router = Router()

router.use(authMiddleware)

router.get('/balance', aiController.getBalance)

// ── Cached AI insight read (DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1) ───────────────
// Pure cache read for the dashboard weekly_report widget — authed but intentionally
// NOT runtime-gated (reading ai_insights never enqueues / charges / calls a
// provider). Generation stays the gated POST /jobs path below.
router.get('/insights/dashboard/weekly-report', aiInsightsController.getDashboardWeeklyReport)

// ── AI job queue API (AI-RUNTIME-JOB-API-1 / BL-198d) ──────────────────────────
// Thin authenticated surface over the BL-198b queue adapter. Every /jobs route
// is gated by `requireAiRuntimeEnabled`: unless AI_RUNTIME_ENABLED is truthy it
// returns 503 AI_RUNTIME_DISABLED and nothing is enqueued. No provider calls, no
// charging, no worker wiring (later owner-gated blocks). The sync `/balance`
// endpoint above is intentionally NOT gated and is unaffected.

// Conservative create-job limiter — additive on top of the global 300/15min
// limiter (never relaxes it). The gate runs first, so only create attempts that
// reach an enabled runtime consume this budget.
const createJobLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Слишком много AI-задач, попробуйте позже' },
})

router.post('/jobs', aiJobsController.requireAiRuntimeEnabled, createJobLimiter, aiJobsController.createJob)
router.get('/jobs', aiJobsController.requireAiRuntimeEnabled, aiJobsController.listJobs)
router.get('/jobs/:id', aiJobsController.requireAiRuntimeEnabled, aiJobsController.getJob)
router.delete('/jobs/:id', aiJobsController.requireAiRuntimeEnabled, aiJobsController.cancelJob)

export default router
