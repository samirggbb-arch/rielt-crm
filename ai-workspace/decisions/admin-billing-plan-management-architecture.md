# Admin Plan & Comisio Coins Management — Architecture

**ID:** ADR-012  
**Status:** proposed  
**Date:** 2026-05-26  
**Task:** ADMIN-PLAN-1 (BL-056)  
**Replaces:** ADMIN-AI-3 (BL-045) — that version referenced Supabase tables which are not used

---

## Context

After AI-LIMITS-1/2 and AI-PARSE-2, the Comisio Coins ledger is operational. Admins currently
provision plans via terminal (`grant-ai-credits.ts`). This is not scalable and creates an
operational bottleneck. We need a safe, auditable admin interface.

---

## Decision

Build a Prisma-native admin billing service with full audit trail. Every plan or coin movement:
1. goes through the existing `ai-credits.service.ts` functions (no direct DB writes)
2. writes an `AiUsageLedger` row (immutable ledger)
3. writes a `PlatformAuditLog` row (append-only audit)
4. requires a non-empty `reason` string from the admin

---

## Data model (existing, no schema changes needed)

```
AiCreditAccount       — per-user account: plan, monthlyCreditsLimit, monthlyCreditsUsed,
                        purchasedCreditsBalance, isAiBlocked, periodStart/End
AiUsageLedger         — immutable ledger: type (monthly_grant|usage|topup|refund|adjustment),
                        creditsDelta, creditsBalanceAfter, metadata
PlatformAuditLog      — append-only admin audit: eventType, actorUserId, entityId, metadata
```

No new migrations required for the core feature. The only schema change that might be needed
is adding `adminActorUserId` to `AiUsageLedger.metadata` — already a JSON field, no migration.

---

## API surface

### Plan management
```
POST /api/admin/users/:userId/plan
  body: { plan: 'trial'|'pro'|'business', reason: string }
  → calls grantMonthlyCredits(userId, plan, periodStart, periodEnd)
  → AiUsageLedger type=monthly_grant
  → PlatformAuditLog eventType=admin.plan.assign

DELETE /api/admin/users/:userId/plan
  body: { reason: string }
  → calls grantMonthlyCredits(userId, 'free', ...) — resets to 0 credits
  → PlatformAuditLog eventType=admin.plan.revoke
```

### Coin management
```
POST /api/admin/users/:userId/coins/grant
  body: { amount: number (1–5000), reason: string }
  → calls grantPurchasedCredits(userId, amount, { reason, adminActorId })
  → AiUsageLedger type=topup
  → PlatformAuditLog eventType=admin.coins.grant

POST /api/admin/users/:userId/coins/revoke
  body: { amount: number (1–5000), reason: string }
  → new revokeAdminCredits() — creates AiUsageLedger type=adjustment with negative delta
  → Does NOT delete any ledger row — only reversal entry
  → PlatformAuditLog eventType=admin.coins.revoke
```

### AI block/unblock
```
POST /api/admin/users/:userId/ai/block
  body: { reason: string }
  → Prisma: AiCreditAccount.update({ isAiBlocked: true })
  → PlatformAuditLog eventType=admin.ai.block

POST /api/admin/users/:userId/ai/unblock
  body: { reason: string }
  → Prisma: AiCreditAccount.update({ isAiBlocked: false })
  → PlatformAuditLog eventType=admin.ai.unblock
```

### Read-only views
```
GET /api/admin/users/:userId/coins/ledger?page=1&limit=50
  → AiUsageLedger rows for userId, newest first

GET /api/admin/users/:userId/audit-log?page=1&limit=50
  → PlatformAuditLog rows for entityId=userId OR actorUserId=userId
```

---

## Invariants

| Rule | Enforcement |
|---|---|
| `reason` required (≥10 chars) | Zod validation in route handler |
| Owner/admin only | `isAdmin` middleware (existing) |
| No ledger row deletion | No DELETE endpoint; DB-level: no DELETE permission in app user (future) |
| No direct `monthlyCreditsUsed` write | Only through `spendAiCredits` / `grantMonthlyCredits` |
| Max +5000 coins per grant | Zod `.max(5000)` |
| Every coin movement → ledger row | Enforced by service functions (not routes) |
| Every admin action → audit log | `auditLogFireAndForget` in `adminBilling.service.ts` |

---

## Service structure

```typescript
// backend/src/services/adminBilling.service.ts

export async function adminGrantPlan(
  adminUserId: string,
  targetUserId: string,
  plan: 'trial' | 'pro' | 'business',
  reason: string,
): Promise<void>

export async function adminRevokePlan(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<void>

export async function adminGrantCoins(
  adminUserId: string,
  targetUserId: string,
  amount: number,
  reason: string,
): Promise<SpendResult>

export async function adminRevokeCoins(
  adminUserId: string,
  targetUserId: string,
  amount: number,
  reason: string,
): Promise<void>  // reversal entry — never throws if balance goes negative (adjustment type)

export async function adminBlockAi(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<void>

export async function adminUnblockAi(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<void>
```

---

## Frontend

- Admin page `/admin/users/:id` — add "Тариф и монеты" tab
- Shows: current plan, period, monthlyRemaining, purchasedBalance, isAiBlocked
- Actions: assign plan (select + reason) / block AI / grant coins / revoke coins
- Confirmation dialog shows preview of new balance before applying
- Read-only tables: AiUsageLedger + PlatformAuditLog (paginated, newest first)

---

## Priority and dependencies

```
AI-LIMITS-1 ✅ → ADMIN-PLAN-1 → BILLING-CREDITS-1 → REF-ARCH-1
                ↓
            ADMIN-AI-2 (read-only dashboard)
            ADMIN-AI-4 (action/model config)
```

ADMIN-PLAN-1 unblocks billing by giving ops a safe way to manually provision plans
during the period before YooKassa integration (BILLING-CREDITS-1) is live.

---

## Not in scope

- Billing provider integration (YooKassa) — that's BILLING-CREDITS-1
- Referral coins — that's REF-ARCH-1
- Action/model config — that's ADMIN-AI-4
- Kill switches — that's ADMIN-AI-5
- Automated plan assignment on payment — that's BILLING-CREDITS-1
