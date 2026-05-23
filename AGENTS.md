# RieltCRM — AI Agent Rules

## Project

RieltCRM is a CRM for real estate agents and agencies.

Main scenarios:
- auth and user profile
- clients
- properties
- rental deals funnel
- tasks, viewings, activities
- analytics
- Telegram bot for quick rental lead actions
- Avito integration: OAuth, import, feed, stats, messages
- admin section

Workspace structure:

- backend: REST API, business logic, Prisma, integrations
- frontend: React SPA
- telegram-bot: separate Telegram polling process
- supabase: legacy/edge functions and SQL migrations
- instructions: docs, audits, deployment notes

## Current stack

Backend:
- Node.js
- TypeScript
- Express 5
- Prisma Client
- PostgreSQL
- JWT/cookie auth
- bcryptjs
- nodemailer
- partial Supabase legacy/fallback layer
- Anthropic Claude API
- Avito API
- Telegram Bot API

Frontend:
- React 19
- TypeScript
- Vite
- React Router
- Zustand
- React Hook Form
- Zod
- Tailwind CSS
- Recharts
- Axios

Bot:
- Node.js
- Telegram long polling
- backend API as the only CRM data source

## Main architecture rule

Routes must stay thin.

Controllers should:
- read req params/body/query
- get userId from auth middleware
- call services
- map service errors to HTTP responses

Services contain business logic.

Do not move business logic into routes.

## Critical risk

The project currently has a hybrid data layer:
- Prisma/PostgreSQL runtime
- Supabase legacy/fallback/integration layer
- Supabase migrations
- Prisma schema

Before editing any data-related service, identify which branch is used:
- Prisma
- Supabase
- both

Do not mix them further without explicit approval.

## Protected areas

Do not casually modify:

- auth middleware
- JWT/cookie auth
- production env validation
- Prisma schema
- Supabase migrations
- Avito token/OAuth logic
- Telegram bot secret validation
- app startup/listen/shutdown
- scheduler side effects
- payment/billing/limits logic

Any change to these areas must include a risk explanation.

## Backend rules

Before editing backend code:

1. Inspect relevant route, controller and service.
2. Identify owner/user isolation requirements.
3. Identify Prisma vs Supabase branch.
4. Check existing error codes.
5. Explain planned files.
6. Make the smallest safe change.
7. Add or suggest tests.

For every backend feature, check:

- ownership/user isolation
- validation
- error mapping
- side effects
- external API failures
- response shape consistency

## Frontend rules

Preserve existing UX style.

Use:
- React
- TypeScript
- Tailwind
- existing API layer
- existing stores
- existing feature structure

Do not create duplicate API clients.

For every UI feature, include:

- loading state
- empty state
- error state
- mobile-safe layout
- clear CTA

## Telegram bot rules

Telegram bot is a separate process.

It must use backend API as the only source of CRM data.

Do not directly access database from telegram-bot.

All bot-to-backend endpoints must be protected with secret header.

Bot state is currently in memory. Do not rely on it for persistent business data.

## Avito rules

Avito integration is high-risk.

Before changing Avito code:
- inspect OAuth state handling
- inspect token refresh
- inspect Supabase/Prisma data path
- do not log tokens/secrets
- mock external fetch in tests

## AI parsing rules

Claude API parsing must be safe.

If Claude returns invalid JSON:
- fallback parser must work
- original flow should not crash
- usage logging should not hide fallback behavior

## Testing rules

Current backend test runner: node:test.

Before finishing a backend change, run or suggest:

```bash
npm test --workspace backend
npm run build --workspace backend

## Prisma migration safety

Migrations touch production data. Every rule here is mandatory.

### Non-destructive by default

Every schema change must be additive. The default migration must generate `ALTER TABLE ADD COLUMN`, not `DROP TABLE` or `CREATE TABLE`.

Never allowed without explicit written approval from the product owner:

- `DROP TABLE`
- `DROP COLUMN`
- `TRUNCATE`
- `DROP TYPE` / recreating an enum with data loss risk
- Any statement that removes or overwrites existing rows
- `prisma migrate reset` (destroys all data)

### Safe rollout for new fields

When adding a new required field to an existing table:

1. Add as nullable (`String?`) or with a default value first
2. Run `prisma migrate dev --name add_field_name` — review generated SQL before applying
3. Backfill existing rows if needed (separate script, not part of migration)
4. Only then make it required in a follow-up migration after data is consistent

### Show SQL before applying

Before running any `prisma migrate dev` or `prisma migrate deploy`:

```bash
# Preview what SQL will be generated — do not apply yet
npx prisma migrate dev --create-only --name describe_change
# Then inspect the generated file in prisma/migrations/
cat backend/prisma/migrations/<timestamp>_describe_change/migration.sql
```

Review the SQL. If it contains `DROP`, `TRUNCATE`, or `CREATE TABLE` on an existing table — stop and ask.

### Schema changes are separate tasks

Never mix a Prisma schema change with UI, backend logic, or unrelated refactoring in the same task. Schema changes require their own task file, their own ADR if architectural, and their own migration review.

### Before merge

Migration SQL must be reviewed in `ai-workspace/security/pre-main-security-checklist.md` block 4.8 before merging into main.