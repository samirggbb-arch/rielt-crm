import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import { isAdminMiddleware } from '../middleware/isAdmin.middleware'
import * as adminController from '../controllers/admin.controller'
import * as adminAiController from '../controllers/admin-ai.controller'
import * as adminAiProvidersController from '../controllers/admin-ai-providers.controller'

const router = Router()

// All routes require authentication
router.use(authMiddleware)

// ── Existing routes (admin check is done inside controller) ───────────────────
router.get('/access', adminController.access)
router.get('/overview', adminController.overview)
router.post('/access', adminController.grantAccess)
router.delete('/access/:id', adminController.revokeAccess)

// ── Billing routes — require isAdminMiddleware ────────────────────────────────
router.get('/users', isAdminMiddleware, adminController.listUsers)
router.get('/users/:id/billing', isAdminMiddleware, adminController.getUserBilling)
router.post('/users/:id/grant-plan', isAdminMiddleware, adminController.grantPlan)
router.delete('/users/:id/plan', isAdminMiddleware, adminController.revokePlan)
router.post('/users/:id/grant-coins', isAdminMiddleware, adminController.grantCoins)
router.post('/users/:id/revoke-coins', isAdminMiddleware, adminController.revokeCoins)
router.post('/users/:id/revoke-available-coins', isAdminMiddleware, adminController.revokeAvailableCoins)
router.post('/users/:id/set-monthly-coins-limit', isAdminMiddleware, adminController.setMonthlyCoinsLimit)
router.post('/users/:id/block-ai', isAdminMiddleware, adminController.blockAi)
router.post('/users/:id/unblock-ai', isAdminMiddleware, adminController.unblockAi)
router.get('/users/:id/ledger', isAdminMiddleware, adminController.getUserLedger)
router.get('/users/:id/audit-log', isAdminMiddleware, adminController.getUserAuditLog)
// TELEGRAM-INBOX-EVENT-LOG-1 — per-user Telegram inbound logs (admin-only, read-only).
router.get('/users/:id/telegram-logs', isAdminMiddleware, adminController.getUserTelegramLogs)

// ── AI Finance dashboard ──────────────────────────────────────────────────────
router.get('/ai-finance/summary', isAdminMiddleware, adminController.getAiFinanceSummary)
router.get('/ai-finance/usage', isAdminMiddleware, adminController.getAiFinanceUsage)
router.get('/ai-finance/export.csv', isAdminMiddleware, adminController.exportAiFinanceCsv)

// ── AI Runtime observability/control (ADMIN-VISIBILITY-1) ─────────────────────
// Admin-only. Read paths call no provider / no charge / no enqueue. Retry is a
// guarded re-queue of a terminal UNCHARGED failure; cancel reuses the adapter.
router.get('/ai/jobs', isAdminMiddleware, adminAiController.listJobs)
router.get('/ai/queue-health', isAdminMiddleware, adminAiController.queueHealth)
// Soft runtime controls (ADMIN-AI-RUNTIME-CONTROLS-1) — read + write the soft
// application switches on top of the hard env gates. No provider/charge/enqueue.
router.get('/ai/runtime-controls', isAdminMiddleware, adminAiController.getRuntimeControls)
router.patch('/ai/runtime-controls', isAdminMiddleware, adminAiController.updateRuntimeControls)
router.get('/ai/jobs/:id', isAdminMiddleware, adminAiController.jobDetail)
router.post('/ai/jobs/:id/retry', isAdminMiddleware, adminAiController.retryJob)
router.post('/ai/jobs/:id/cancel', isAdminMiddleware, adminAiController.cancelJob)

// AI provider config (ADMIN-AI-PROVIDER-CONTROL-1) — admin-managed provider/model/cost/limits.
// Read + write the SELECTION only; never stores/returns API keys. Audit-logged mutations.
router.get('/ai/providers', isAdminMiddleware, adminAiProvidersController.listProviders)
router.patch('/ai/providers/:useCase', isAdminMiddleware, adminAiProvidersController.updateProvider)
router.post('/ai/providers/test', isAdminMiddleware, adminAiProvidersController.testProvider)
router.post('/ai/providers/test-voice-capability', isAdminMiddleware, adminAiProvidersController.testVoiceCapability)

export default router
