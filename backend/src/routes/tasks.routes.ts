import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as tasksController from '../controllers/tasks.controller'

const router = Router()

router.use(authMiddleware)

router.get('/', tasksController.list)
router.post('/', tasksController.create)
router.patch('/:id', tasksController.update)
router.delete('/:id', tasksController.remove)

export default router
