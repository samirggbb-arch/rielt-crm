import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as tasksController from '../controllers/tasks.controller'
import { validate, CreateTaskSchema, UpdateTaskSchema } from '../validators/schemas'

const router = Router()

router.use(authMiddleware)

router.get('/', tasksController.list)
router.post('/', validate(CreateTaskSchema), tasksController.create)
router.patch('/:id', validate(UpdateTaskSchema), tasksController.update)
router.delete('/:id', tasksController.remove)

export default router
