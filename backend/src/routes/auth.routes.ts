import { Router } from 'express'
import * as authController from '../controllers/auth.controller'
import { authMiddleware } from '../middleware/auth.middleware'
import { validate, LoginSchema, RegisterSchema, ForgotPasswordSchema, ResetPasswordSchema, ChangePasswordSchema } from '../validators/schemas'

const router = Router()

router.post('/signup', validate(RegisterSchema), authController.register)
router.post('/login', validate(LoginSchema), authController.login)
router.post('/logout', authController.logout)
router.post('/forgot-password', validate(ForgotPasswordSchema), authController.forgotPassword)
router.post('/reset-password', validate(ResetPasswordSchema), authController.resetPassword)
router.post('/change-password', authMiddleware, validate(ChangePasswordSchema), authController.changePassword)
router.get('/me', authMiddleware, authController.me)
router.post('/telegram-miniapp', authController.telegramMiniAppAuth)

export default router
