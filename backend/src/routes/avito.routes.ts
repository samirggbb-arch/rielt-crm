import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as avitoController from '../controllers/avito.controller'

const router = Router()

// Public — no auth required
router.get('/feed/:token.xml', avitoController.feedXml)
router.post('/incoming-message', avitoController.ingestIncomingMessage)
router.get('/oauth/callback', avitoController.oauthCallback)

// Protected — JWT required
router.use(authMiddleware)

router.get('/account', avitoController.getAccount)
router.delete('/account', avitoController.disconnect)
router.get('/oauth/connect', avitoController.getOAuthConnect)

router.post('/import-items', avitoController.importItems)
router.get('/properties/:propertyId/publication', avitoController.getPublication)
router.post('/properties/:propertyId/publish', avitoController.publishProperty)
router.post('/properties/:propertyId/sync-price', avitoController.syncPrice)
router.get('/properties/:propertyId/stats', avitoController.getStats)

export default router
