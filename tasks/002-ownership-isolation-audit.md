# Task 002: Ownership and isolation audit

## Goal

Audit RieltCRM backend services for missing ownership and user isolation checks.

The goal is to find where one user could potentially access, modify or delete another user's data.

This is an audit-only task. Do not change runtime code.

## Business value

RieltCRM stores sensitive CRM data:
- clients
- properties
- deals
- tasks
- showings
- Telegram links
- Avito tokens
- settings
- team data

If ownership isolation is broken, this can become an IDOR/security issue.

## Scope

Allowed:
- read backend source files
- inspect routes/controllers/services
- inspect middleware
- inspect ownership helpers
- create or update documentation only

Allowed output files:
- instructions/audits/ownership-isolation-audit.md

Forbidden:
- modifying backend runtime code
- modifying frontend code
- modifying telegram-bot code
- modifying Prisma schema
- modifying Supabase migrations
- modifying package.json
- installing dependencies

## Areas to inspect

Backend:
- backend/src/routes/*
- backend/src/controllers/*
- backend/src/services/*
- backend/src/middleware/auth.middleware.ts
- backend/src/utils/ownership.ts
- backend/src/lib/prisma.ts
- backend/src/lib/supabase.ts

Important services:
- auth.service.ts
- clients.service.ts
- properties.service.ts
- deals.service.ts
- tasks.service.ts if present
- telegram.service.ts
- avito.service.ts
- settings.service.ts
- analytics.service.ts
- admin.service.ts

## What to check

For each endpoint/service operation, check:

1. Does it require authenticated userId?
2. Does it filter database queries by userId?
3. Does it verify ownership before reading a single entity?
4. Does it verify ownership before updating?
5. Does it verify ownership before deleting?
6. Does it verify ownership before linking entities?
   - deal -> client
   - deal -> property
   - task -> deal
   - showing -> deal
   - photo -> property
7. Does it expose data from another user through analytics or admin?
8. Does it use Prisma, Supabase, or both?
9. Does the response shape accidentally include secrets/tokens?
10. Are Telegram bot endpoints protected by secret header?
11. Are Avito tokens protected and never returned to frontend?

## Required report structure

Create:

```text
instructions/audits/ownership-isolation-audit.md

Report format:

# Ownership and Isolation Audit

## Summary

Short overview of risk level.

## High-risk findings

For each finding:

- ID
- Severity: Critical / High / Medium / Low
- File
- Function / route
- Problem
- Why it matters
- Recommended fix
- Suggested test

## Medium-risk findings

Same structure.

## Low-risk findings

Same structure.

## Safe areas

List areas that already have good ownership protection.

## Prisma vs Supabase notes

Explain where ownership is handled through Prisma, Supabase, or both.

## Recommended implementation order

Give a numbered list of safe follow-up tasks.

## Claude Code fix prompts

For each high-risk issue, provide a small isolated prompt that can be used later to fix it.