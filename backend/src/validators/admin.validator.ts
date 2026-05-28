import { z } from 'zod'

const reasonField = z.string().min(10, 'reason must be at least 10 characters')

export const GrantPlanSchema = z.object({
  plan: z.enum(['free', 'trial', 'pro', 'business']),
  reason: reasonField,
})

export const RevokePlanSchema = z.object({
  reason: reasonField,
})

export const GrantCoinsSchema = z.object({
  amount: z
    .number()
    .int('amount must be an integer')
    .min(1, 'amount must be at least 1')
    .max(5000, 'amount cannot exceed 5000'),
  reason: reasonField,
})

export const RevokeCoinsSchema = GrantCoinsSchema

export const RevokeAvailableCoinsSchema = z.object({
  amount: z
    .number()
    .int('amount must be an integer')
    .min(1, 'amount must be at least 1')
    .max(10000, 'amount cannot exceed 10000'),
  reason: reasonField,
})

export const BlockAiSchema = z.object({
  reason: reasonField,
})

export const UnblockAiSchema = BlockAiSchema

export const SetMonthlyLimitSchema = z.object({
  monthlyLimit: z
    .number()
    .int('monthlyLimit must be an integer')
    .min(0, 'monthlyLimit cannot be negative')
    .max(10000, 'monthlyLimit cannot exceed 10000'),
  reason: reasonField,
})

export const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})
