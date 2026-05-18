import type { Request, Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import prisma from '../utils/prisma'
import * as authService from '../services/auth.service'

export async function register(req: Request, res: Response) {
  try {
    const { fullName, email, password, companyName } = req.body
    const result = await authService.register(fullName, email, password, companyName)
    res.status(201).json(result)
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'EMAIL_TAKEN') {
      res.status(409).json({ error: 'Email already in use' })
    } else {
      res.status(500).json({ error: 'Registration failed' })
    }
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body
    const result = await authService.login(email, password)
    res.json(result)
  } catch {
    res.status(401).json({ error: 'Invalid email or password' })
  }
}

export async function forgotPassword(req: Request, res: Response) {
  try {
    await authService.forgotPassword(req.body.email)
    res.json({ success: true, message: 'If the email exists, a reset link was sent' })
  } catch {
    res.status(500).json({ error: 'Failed to process request' })
  }
}

export async function resetPassword(req: Request, res: Response) {
  try {
    const { token, newPassword } = req.body
    await authService.resetPassword(token, newPassword)
    res.json({ success: true, message: 'Password updated' })
  } catch {
    res.status(400).json({ error: 'Invalid or expired token' })
  }
}

export async function me(req: AuthRequest, res: Response) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, email: true, fullName: true, avatarUrl: true, createdAt: true },
    })
    res.json({ user })
  } catch {
    res.status(500).json({ error: 'Failed to fetch user' })
  }
}
