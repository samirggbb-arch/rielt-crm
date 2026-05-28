import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as aiController from '../controllers/ai.controller'

const router = Router()

router.use(authMiddleware)

router.get('/balance', aiController.getBalance)

export default router
