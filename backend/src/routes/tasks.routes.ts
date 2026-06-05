import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as tasksController from '../controllers/tasks.controller'

// Validation moved from route-level `validate(Schema)` middleware to the
// controller in TASKS-VALIDATOR-EXTRACT-1 / BL-190. The controller calls
// `validateCreateTaskBody` / `validateUpdateTaskBody` from
// `validators/tasks.validator.ts` and emits the same 400 envelope on
// failure. URLs / methods / authentication are unchanged.

const router = Router()

router.use(authMiddleware)

router.get('/', tasksController.list)
router.post('/', tasksController.create)
router.patch('/:id', tasksController.update)
router.delete('/:id', tasksController.remove)

export default router
