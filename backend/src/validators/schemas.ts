import { z } from 'zod'
import type { Request, Response, NextFunction } from 'express'

// ── Auth ──────────────────────────────────────────────────────────────────────

export const LoginSchema = z.object({
  email: z.string().email('Некорректный email'),
  password: z.string().min(1, 'Пароль обязателен').max(128),
})

export const RegisterSchema = z.object({
  fullName: z.string().min(2, 'Имя от 2 символов').max(100),
  email: z.string().email('Некорректный email').max(255),
  password: z.string().min(8, 'Пароль должен быть не короче 8 символов').max(128),
  companyName: z.string().max(200).optional(),
})

export const ForgotPasswordSchema = z.object({
  email: z.string().email('Некорректный email'),
})

export const ResetPasswordSchema = z.object({
  token: z.string().min(1, 'Токен обязателен'),
  newPassword: z.string().min(8, 'Пароль должен быть не короче 8 символов').max(128),
})

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Текущий пароль обязателен').max(128),
  newPassword: z.string().min(8, 'Новый пароль должен быть не короче 8 символов').max(128),
})

// AUTH-EMAIL-VERIFICATION-1 — raw token from the verification link.
export const VerifyEmailSchema = z.object({
  token: z.string().min(1, 'Токен обязателен').max(256),
})

// ── Tasks ─────────────────────────────────────────────────────────────────────

export const CreateTaskSchema = z.object({
  title: z.string().min(1, 'Название обязательно').max(500).trim(),
  description: z.string().max(2000).optional().nullable(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  dueAt: z.string().optional().nullable(),
  dealId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
})

export const UpdateTaskSchema = z.object({
  status: z.enum(['open', 'in_progress', 'done', 'cancelled']).optional(),
  title: z.string().min(1).max(500).trim().optional(),
  description: z.string().max(2000).optional().nullable(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueAt: z.string().optional().nullable(),
})

// ── Clients ───────────────────────────────────────────────────────────────────

export const CreateClientSchema = z.object({
  fullName: z.string().min(2).max(100),
  phone: z.string().min(1).max(32),
  email: z.string().email().max(255),
  status: z.enum(['Hot', 'Warm', 'Cold', 'Closed']),
  budget: z.number().min(0).max(999_999_999).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
})

export const UpdateClientSchema = CreateClientSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Нет данных для обновления' },
)

// ── Deals ─────────────────────────────────────────────────────────────────────

export const CreateDealSchema = z.object({
  title: z.string().max(255).optional().nullable(),
  dealType: z.enum(['purchase', 'sale', 'rent', 'commercial']),
  status: z.string(),
  pipelineStage: z.string(),
  clientId: z.string().optional().nullable(),
  propertyId: z.string().optional().nullable(),
  amount: z.number().min(0),
  commissionPercent: z.number().min(0).max(100).optional().nullable(),
  probability: z.number().min(0).max(100).optional(),
  expectedCloseDate: z.string().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  rentDetails: z.record(z.string(), z.unknown()).optional(),
})

export const UpdateDealSchema = CreateDealSchema.partial()

// ── Properties ────────────────────────────────────────────────────────────────

export const CreatePropertySchema = z.object({
  address: z.string().min(1).max(300),
  propertyType: z.enum(['apartment', 'house', 'commercial', 'land']),
  listingCategory: z.enum(['residential', 'rent', 'commercial']).optional(),
  price: z.number().min(0),
  area: z.number().min(0).optional().nullable(),
  bedrooms: z.number().int().min(0).optional().nullable(),
  bathrooms: z.number().int().min(0).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  status: z.enum(['draft', 'active', 'reserved', 'sold', 'archived']).optional(),
  photos: z.array(z.object({ storagePath: z.string(), publicUrl: z.string().optional() })).optional(),
})

export const UpdatePropertySchema = CreatePropertySchema.partial()

// ── Validate middleware ───────────────────────────────────────────────────────

export function validate(schema: z.ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      const messages = (result.error as z.ZodError).issues.map((e: z.ZodIssue) => e.message)
      // `code: 'VALIDATION_ERROR'` is global (every endpoint that uses validate()) — purely
      // additive; existing consumers reading `error` / `details` continue to work unchanged.
      res.status(400).json({ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: messages })
      return
    }
    req.body = result.data
    next()
  }
}
