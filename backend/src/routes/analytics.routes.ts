import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import { analytics } from '../controllers/analytics.controller'

const router = Router()

router.use(authMiddleware)
router.get('/', analytics)

export default router
