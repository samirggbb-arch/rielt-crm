# Ownership and Isolation Audit

**Date:** 2026-05-21
**Scope:** backend only
**Task:** 002-ownership-isolation-audit

---

## Summary

The backend correctly applies `userId` isolation in the vast majority of operations. All
routes require `authMiddleware`. List and single-fetch queries are consistently filtered by
`userId`. The main findings are four confirmed design issues and four possible risks.

No critical IDOR vulnerability was found. The highest-priority issues are the Avito
`feedToken` exposure and the inconsistent final-write pattern in `clients.service.ts`.

---

## Files inspected

| File | Purpose |
|---|---|
| `src/middleware/auth.middleware.ts` | JWT/cookie authentication |
| `src/utils/ownership.ts` | Shared ownership assertion helpers |
| `src/routes/clients.routes.ts` | Client CRUD routes |
| `src/routes/deals.routes.ts` | Deal CRUD + sub-resources |
| `src/routes/properties.routes.ts` | Property CRUD |
| `src/routes/tasks.routes.ts` | Standalone task CRUD |
| `src/routes/analytics.routes.ts` | Analytics endpoint |
| `src/routes/admin.routes.ts` | Admin panel routes |
| `src/routes/settings.routes.ts` | User settings routes |
| `src/routes/telegram.routes.ts` | Telegram bot + webhook routes |
| `src/routes/avito.routes.ts` | Avito integration routes |
| `src/controllers/clients.controller.ts` | Client handlers |
| `src/controllers/deals.controller.ts` | Deal handlers |
| `src/controllers/tasks.controller.ts` | Task handlers |
| `src/controllers/admin.controller.ts` | Admin handlers |
| `src/controllers/settings.controller.ts` | Settings handlers |
| `src/controllers/avito.controller.ts` | Avito handlers |
| `src/controllers/telegram.controller.ts` | Telegram handlers |
| `src/services/clients.service.ts` | Client business logic |
| `src/services/deals.service.ts` | Deal business logic |
| `src/services/properties.service.ts` | Property business logic |
| `src/services/analytics.service.ts` | Analytics aggregation |
| `src/services/settings.service.ts` | User settings |
| `src/services/admin.service.ts` | Admin overview |
| `src/services/avito.service.ts` | Avito integration |
| `src/services/telegram.service.ts` | Telegram bot integration |
| `src/config/env.ts` | Production env validator |

---

## How authentication works

`authMiddleware` reads the JWT from either:
- `req.cookies.token` (httpOnly cookie)
- `Authorization: Bearer <token>` header

If `USE_SUPABASE_AUTH=true` and Supabase is configured, the token is verified via
`supabaseAdmin.auth.getUser(token)`. Otherwise, `verifyToken(token)` decodes the local JWT
and populates `req.userId` and `req.userEmail`.

All routes use `router.use(authMiddleware)` at the router level, except:
- `GET /api/avito/feed/:token.xml` — public, token-based capability URL
- `POST /api/avito/incoming-message` — webhook, secret-header auth
- `GET /api/avito/oauth/callback` — OAuth redirect, no user session at call time
- `POST /api/telegram/webhook` — webhook, `X-Telegram-Bot-Api-Secret-Token` header
- `POST /api/telegram/webhook/test` — development-only echo endpoint (guarded by `NODE_ENV !== 'production'`)
- `POST /api/telegram/bot/*` — internal bot endpoints, guarded by `TELEGRAM_BOT_SECRET` header

---

## Confirmed issues

### C1 — `clients.service.ts`: final write uses `{ id }` without `userId`

**Location:** `clients.service.ts` — `updateClient` (Prisma path, line ~218) and `deleteClient` (Prisma path, line ~238)

**Pattern:**

```typescript
// ownership check
const existing = await prisma.client.findFirst({ where: { id, userId } })
if (!existing) throw new Error('NOT_FOUND')

// final write — userId NOT included
return prisma.client.update({ where: { id }, data: updates })
await prisma.client.delete({ where: { id } })
```

**Problem:** The ownership check and the final mutation are two separate DB round-trips. If
the record were reassigned between them, the update or delete would operate on a record the
user does not own. In practice this is very low-risk (clients are never reassigned), but it
is an inconsistency with the rest of the codebase where writes include `userId` in the
`where` clause, and it is the pattern used for IDOR vulnerabilities.

The Supabase path does not have this issue: `.update(...).eq('user_id', userId)` is
always atomic.

**Severity:** Low (no active exploit path) — but should be fixed for consistency.

**Safe fix:** Add `userId` to the Prisma `update` and `delete` where clauses, and remove the
separate `findFirst` check.

---

### C2 — Avito `feedToken` returned in authenticated API response

**Location:** `avito.service.ts` `getAccountStatus` → `avito.controller.ts` `getAccount`

**Response shape:**

```json
{
  "connected": true,
  "profileName": "...",
  "avitoUserId": "...",
  "feedToken": "abc123xyz",
  "hasToken": true
}
```

**Problem:** `feedToken` is a long-lived capability token that grants **unauthenticated**
read access to all published property listings via `GET /api/avito/feed/:token.xml`. Once a
user's feedToken is obtained from the API response (e.g., via XSS, request logging, or
session sharing), an attacker can access the feed indefinitely.

The feedToken has no expiry and is never rotated.

**Severity:** Medium — the token is a read-only secret, but exposure is permanent.

**Safe fix:** Do not return `feedToken` in the API response. Either generate a temporary
signed URL server-side on demand, or only return whether a feed is active (`hasFeed: boolean`).

---

### C3 — Avito feed XML endpoint is fully public

**Location:** `avito.routes.ts` line 6, `avito.controller.ts` `feedXml`, `avito.service.ts` `buildFeedXml`

```typescript
// Public — no auth required
router.get('/feed/:token.xml', avitoController.feedXml)
```

**Problem:** The endpoint serves all published property listings (address, description,
price, area, rooms, photos) for any account identified by `feedToken`. There is no
authentication, rate limiting, or IP restriction. The `feedToken` is effectively the only
protection.

Combined with C2, a token leaked from any source gives permanent unauthenticated access to
a user's entire published property inventory.

**Severity:** Medium — data is already intended to be public on Avito, but exposure through
the CRM itself is an unexpected channel.

**Note:** This is architecturally required for the Avito autoload integration (Avito must
be able to fetch the feed without a user session). The fix is to eliminate or reduce the
scope of what `feedToken` reveals (see C2).

---

### C4 — `admin.service.ts` `getAdminOverview` exposes cross-tenant data with no guard at service level

**Location:** `admin.service.ts` `getAdminOverview`

```typescript
export async function getAdminOverview() {
  const [totalUsers, totalDeals, totalClients, totalProperties, recentUsers] = await Promise.all([
    prisma.user.count(),       // ALL users
    prisma.deal.count(),       // ALL deals
    prisma.client.count(),     // ALL clients
    prisma.property.count(),   // ALL properties
    ...
  ])
```

**Problem:** `getAdminOverview` intentionally returns cross-tenant aggregated data. The
403 guard exists in `admin.controller.ts` via `hasAdminAccess(req)`. However, the service
itself has no guard — it can be called with any userId and will return all data.

If the controller guard were ever missing, removed, or accidentally bypassed (e.g., in a
new route), all user data would be exposed.

**Severity:** Low — there is currently no bypass. Risk is architectural.

**Safe fix:** Have `getAdminOverview` accept a `callerUserId` and verify admin status
inside the service itself before executing any query, rather than relying solely on the
controller layer.

---

## Possible risks

### P1 — JWT tokens are not invalidated on logout or user deletion

**Location:** `auth.middleware.ts` `verifyToken`

The JWT is verified by signature and expiry only. There is no token blocklist or session
table. A token issued to a user that was later deleted (or who changed their password) remains
valid until the token's `exp` claim is reached.

**Risk:** A deleted or blocked user can continue to make authenticated requests for the
remaining lifetime of their JWT.

**Verdict:** Standard JWT trade-off. Low severity unless the app needs immediate revocation.
Document expected JWT TTL.

---

### P2 — Telegram bot can create unlimited clients in any linked user's account

**Location:** `telegram.service.ts` `createLeadFromTelegram` and `/add_client` command

A Telegram user with a valid `chatId` linked to a CRM user can send `/add_client` or
structured leads to the backend and create clients in that user's CRM account without any
rate limit or quota check in the service layer.

**Risk:** Abuse by a legitimate user or by anyone with access to the bot (if the bot is
public). No flood protection at the service level — `createClient` will always succeed.

**Verdict:** Possible risk. Depends on whether the bot is public or invite-only.
Add a per-user rate limit on Telegram-originated client creation.

---

### P3 — Avito OAuth `state` parameter used as user binding without expiry enforcement in service

**Location:** `avito.service.ts` `handleOAuthCallback`

The OAuth flow generates a random `state` and stores it in `avito_oauth_states` to bind
the callback to a userId. The state is checked by `.eq('state', state)`. No expiry column
is visible in the Supabase query; expiry enforcement was not confirmed.

**Risk:** If `avito_oauth_states` records are never cleaned up or have no expiry, an old
state could be replayed to link a different Avito account to a user.

**Verdict:** Possible risk. Confirm whether `avito_oauth_states` has a `created_at`-based
TTL or row-level expiry.

---

### P4 — `deals.service.ts` `completeDealTask` — task ownership is indirect

**Location:** `deals.service.ts` `completeDealTask` (line ~251)

```typescript
await fetchDeal(dealId, userId)          // verifies deal is owned
const tasks = await prisma.dealTask.findMany({ where: { id: taskId, dealId } })
// userId NOT in where clause
```

The task is verified against `dealId`, and the `dealId` is verified as owned by `userId`.
This forms a valid ownership chain (`taskId → dealId → userId`). However, if `taskId` were
ever allowed to belong to a different deal, the check would pass incorrectly.

**Verdict:** Low risk — the ownership chain is logically sound. Consider adding `userId`
to the task query for defence-in-depth.

---

## What was found to be correct

The following areas were inspected and found to correctly enforce `userId` isolation:

| Area | Check | Notes |
|---|---|---|
| `clients.service.ts` `listClients` | `eq('user_id', userId)` / `where: { userId }` | ✓ both paths |
| `clients.service.ts` `getClient` | `eq('user_id', userId)` / `findFirst({ id, userId })` | ✓ both paths |
| `clients.service.ts` `createClient` | `user_id: userId` / `userId` in data | ✓ both paths |
| `clients.service.ts` `updateClient` (Supabase) | `.eq('user_id', userId)` on update | ✓ |
| `clients.service.ts` `deleteClient` (Supabase) | `.eq('user_id', userId)` on delete | ✓ |
| `deals.service.ts` all reads | `fetchDeal(id, userId)` internal helper | ✓ throws NOT_FOUND |
| `deals.service.ts` `createDeal` | `resolveOwnedClientId` + `resolveOwnedPropertyId` | ✓ cross-resource |
| `deals.service.ts` `updateDeal` | `resolveOwnedClientId` + `resolveOwnedPropertyId` | ✓ cross-resource |
| `deals.service.ts` showings | `fetchDeal` + `findFirst({ id, dealId })` | ✓ |
| `properties.service.ts` all operations | `fetchProperty(id, userId)` internal helper | ✓ |
| `properties.service.ts` `deletePhoto` | `fetchProperty` + `{ id: photoId, propertyId }` | ✓ via property chain |
| `tasks.controller.ts` list | `where: { userId: req.userId }` | ✓ direct |
| `tasks.controller.ts` update/delete | `findFirst({ id, userId: req.userId })` | ✓ |
| `tasks.controller.ts` create | `assertDealOwned(dealId, req.userId)` | ✓ cross-resource |
| `analytics.service.ts` | `eq('user_id', userId)` / `where: { userId }` | ✓ both paths |
| `settings.service.ts` all operations | all scoped to authenticated `userId` | ✓ |
| `settings.service.ts` `updateTeamMember` | `eq('user_id', userId)` / `{ ownerId: userId }` | ✓ |
| `settings.service.ts` `revokeApiKey` | `eq('user_id', userId)` / `{ id, userId }` | ✓ |
| `avito.service.ts` `publishProperty` | `eq('user_id', userId)` on property lookup | ✓ |
| `avito.service.ts` `syncPropertyPrice/Stats` | `requireActiveAccount(userId)` + ownership | ✓ |
| `avito.service.ts` `getPropertyPublication` | `eq('user_id', userId)` | ✓ |
| `avito.service.ts` `ingestIncomingMessage` | resolves userId via `avito_user_id` lookup | ✓ |
| `telegram.service.ts` connection endpoints | all scoped to `req.userId` | ✓ |
| `telegram.service.ts` bot commands | `findSettingsByChatId` → userId | ✓ |
| Admin controller | `hasAdminAccess(req)` before all data-returning endpoints | ✓ |
| Telegram bot endpoints | `hasBotAccess(req)` — fails if no `TELEGRAM_BOT_SECRET` | ✓ |
| Avito webhook | `avitoWebhookAuthorized(req)` — fails if no `AVITO_WEBHOOK_SECRET` | ✓ |

---

## Priority order for fixes

| Priority | ID | Issue | Effort |
|---|---|---|---|
| 1 | C2 + C3 | Stop returning `feedToken` in API response | Small |
| 2 | C1 | Add `userId` to Prisma `update`/`delete` in `clients.service.ts` | Small |
| 3 | C4 | Move admin access check into service layer | Small |
| 4 | P2 | Add rate limit to Telegram-originated client creation | Small |
| 5 | P3 | Confirm OAuth state expiry in `avito_oauth_states` | Investigation |
| 6 | P1 | Document JWT TTL; consider refresh-token rotation | Medium |
| 7 | P4 | Add `userId` to `completeDealTask` task query | Trivial |
