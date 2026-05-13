import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as settingsController from '../controllers/settings.controller'

const router = Router()

router.use(authMiddleware)

router.get('/', settingsController.get)
router.put('/profile', settingsController.updateProfile)
router.put('/notifications', settingsController.updateNotifications)
router.put('/modules', settingsController.updateModules)
router.patch('/team/:id', settingsController.updateTeamMember)
router.delete('/team/:id', settingsController.deleteTeamMember)
router.post('/api-keys', settingsController.createApiKey)
router.delete('/api-keys/:id', settingsController.revokeApiKey)

export default router
