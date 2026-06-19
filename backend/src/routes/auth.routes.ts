import { Router } from 'express'
import * as authController from '../controllers/auth.controller'
import { authMiddleware } from '../middleware/auth.middleware'
import { validate, LoginSchema, RegisterSchema, ForgotPasswordSchema, ResetPasswordSchema, ChangePasswordSchema, VerifyEmailSchema } from '../validators/schemas'

const router = Router()

router.post('/signup', validate(RegisterSchema), authController.register)
router.post('/login', validate(LoginSchema), authController.login)
router.post('/logout', authController.logout)
router.post('/forgot-password', validate(ForgotPasswordSchema), authController.forgotPassword)
router.post('/reset-password', validate(ResetPasswordSchema), authController.resetPassword)
router.post('/change-password', authMiddleware, validate(ChangePasswordSchema), authController.changePassword)
router.get('/me', authMiddleware, authController.me)
router.post('/telegram-miniapp', authController.telegramMiniAppAuth)
// AUTH-EMAIL-VERIFICATION-1 — resend is authenticated (no enumeration); verify is public
// (token-based, reveals no email). The resend rate limiter is wired in app.ts.
router.post('/resend-verification', authMiddleware, authController.resendVerification)
router.post('/verify-email', validate(VerifyEmailSchema), authController.verifyEmail)

export default router
