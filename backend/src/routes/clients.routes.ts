import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as clientsController from '../controllers/clients.controller'

const router = Router()

router.use(authMiddleware)

router.get('/', clientsController.list)
router.post('/', clientsController.create)
router.get('/:id', clientsController.getOne)
router.put('/:id', clientsController.update)
router.delete('/:id', clientsController.remove)

export default router
