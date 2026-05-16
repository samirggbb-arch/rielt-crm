import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as adminController from '../controllers/admin.controller'

const router = Router()

// All routes below require authentication
router.use(authMiddleware)

router.get('/access', adminController.access)
router.get('/overview', adminController.overview)
router.post('/access', adminController.grantAccess)
router.delete('/access/:id', adminController.revokeAccess)

export default router
