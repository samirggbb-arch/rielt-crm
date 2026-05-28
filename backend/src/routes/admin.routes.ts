import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import { isAdminMiddleware } from '../middleware/isAdmin.middleware'
import * as adminController from '../controllers/admin.controller'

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

// ── AI Finance dashboard ──────────────────────────────────────────────────────
router.get('/ai-finance/summary', isAdminMiddleware, adminController.getAiFinanceSummary)
router.get('/ai-finance/usage', isAdminMiddleware, adminController.getAiFinanceUsage)
router.get('/ai-finance/export.csv', isAdminMiddleware, adminController.exportAiFinanceCsv)

export default router
