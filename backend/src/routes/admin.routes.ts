import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as adminController from '../controllers/admin.controller'

const router = Router()

// Public — no auth required
router.get('/debug', (_req, res) => {
  const raw = process.env.ADMIN_EMAILS ?? ''
  res.json({
    adminEmailsEnv: raw,
    adminEmailsParsed: raw.split(',').map((e) => e.trim()).filter(Boolean),
    nodeEnv: process.env.NODE_ENV,
  })
})

// All routes below require authentication
router.use(authMiddleware)

router.get('/access', adminController.access)
router.get('/overview', adminController.overview)
router.post('/access', adminController.grantAccess)
router.delete('/access/:id', adminController.revokeAccess)

export default router
