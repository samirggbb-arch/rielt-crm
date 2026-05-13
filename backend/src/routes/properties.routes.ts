import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as propertiesController from '../controllers/properties.controller'

const router = Router()

router.use(authMiddleware)

router.get('/', propertiesController.list)
router.post('/', propertiesController.create)
router.post('/import', propertiesController.importProperties)
router.get('/:id', propertiesController.getOne)
router.put('/:id', propertiesController.update)
router.delete('/:id', propertiesController.remove)
router.delete('/:id/photos/:photoId', propertiesController.removePhoto)

export default router
