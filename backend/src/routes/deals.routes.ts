import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as dealsController from '../controllers/deals.controller'

const router = Router()

router.use(authMiddleware)

router.get('/', dealsController.list)
router.post('/', dealsController.create)
router.get('/export.csv', dealsController.exportCsv)
router.get('/properties-select', dealsController.propertiesForSelect)
router.get('/:id', dealsController.getOne)
router.put('/:id', dealsController.update)
router.patch('/:id/status', dealsController.patchStatus)
router.patch('/:id/stage', dealsController.patchStage)
router.post('/:id/rent-action', dealsController.rentAction)
router.post('/:id/tasks', dealsController.createTask)
router.patch('/:id/tasks/:taskId/complete', dealsController.completeTask)
router.post('/:id/showings', dealsController.createShowing)
router.patch('/:id/showings/:showingId', dealsController.updateShowing)
router.delete('/:id', dealsController.remove)

export default router
