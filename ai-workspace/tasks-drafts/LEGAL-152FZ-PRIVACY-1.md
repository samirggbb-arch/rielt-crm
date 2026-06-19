# LEGAL-152FZ-PRIVACY-1

**Priority:** P0
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started
**Note:** This draft lists requirements and open questions. It does **not** assert legal conclusions; a qualified Russian lawyer must make the determinations.

## Why this matters
The product stores personal data of Russian citizens (User/Client `fullName`, `phone`, `email`) and the AI path sends some of that data to the EU gateway → Anthropic (cross-border transfer). Under Russian law 152-FZ this raises obligations around lawful processing, consent, data localization, and cross-border transfer. There is currently **no published privacy policy, no consent flow, and no completed legal review** — yet the landing copy already references a privacy policy that does not exist in-repo. Legal exposure grows with every customer onboarded.

## Current verified state
- PII stored: User (`fullName`, `email`), Client (`fullName`, `phone`, `email`) — `backend/prisma/schema.prisma`.
- Backend/DB hosted in Russia (Timeweb) — relevant to 152-FZ localization, but to be legally confirmed.
- AI path: EU gateway forwards data to Anthropic (`ai-workspace/decisions/ru-core-eu-ai-gateway-architecture.md` notes the cross-border transfer concern and that consent/DPA may be required).
- `AI-REDACTION-1` (PII redaction before gateway calls) is planned but NOT implemented.
- `SEC-LEGAL-1` legal review referenced but not completed.
- No `/privacy` page, no consent capture at signup, no DPA document in repo.

## Scope
- Produce a structured list of **legal review requirements** for counsel (not conclusions).
- Define the artifacts the product must publish/implement to support compliance:
  - Privacy policy (Russian).
  - User consent capture (signup + AI processing + cross-border transfer where applicable).
  - Record of personal-data processing purposes and categories.
  - Cross-border transfer disclosure / mechanism for the EU-gateway→Anthropic path.
- Identify the data-localization questions (primary processing on RU servers) for counsel.
- Map which product changes are gated by legal answers (e.g., consent UI, AI-REDACTION-1).

## Out of scope
- Implementing the consent UI / privacy page (separate frontend task once content is approved).
- Implementing PII redaction (AI-REDACTION-1).
- Making legal determinations in-house.

## Implementation plan
1. **Inventory** all personal-data categories, purposes, storage locations, and flows (CRM storage, Telegram linking, AI gateway, email).
2. **Draft a counsel brief** listing review requirements:
   - Lawful basis for processing under 152-FZ.
   - Localization obligations (primary processing on RU servers) — confirm current hosting satisfies them.
   - Consent requirements: scope, wording, when required, withdrawal.
   - Cross-border transfer (Anthropic via EU gateway): permitted mechanism, required consent/DPA, adequacy considerations.
   - Operator registration / Roskomnadzor notification obligations (question for counsel).
   - Data subject rights handling (access, deletion) and retention limits.
3. **List required artifacts** with owners: privacy policy text, consent strings, DPA template, internal processing record.
4. **Define product gates:** which features cannot serve customers until legal sign-off (e.g., AI on raw PII until AI-REDACTION-1 + consent).
5. Track answers and resulting follow-up tasks; do not implement until counsel responds.

## Acceptance criteria
- A counsel-ready brief exists enumerating all 152-FZ review questions (no in-house conclusions).
- A complete personal-data inventory + flow map is documented.
- A list of required published/implemented artifacts with owners exists.
- Product gates are explicitly recorded (what must not ship to customers pre-sign-off).

## Tests / checks
- Review brief covers: lawful basis, localization, consent, cross-border transfer, data-subject rights, retention, registration — all present.
- Inventory cross-checked against schema + actual data flows (CRM, Telegram, AI gateway, email).

## Rollback plan
- Documentation-only; nothing to roll back. No code/runtime changes.

## Risks
- Proceeding to paid customers before legal answers → regulatory exposure.
- Landing page claims a privacy policy that doesn't exist → misrepresentation; flag for immediate content fix once policy is drafted.
- Assuming hosting satisfies localization without confirmation.

## Dependencies
- Gates / informs AI-REDACTION-1 and any consent-UI frontend task.
- External: Russian legal counsel.

## Do-not-do list
- ❌ Do not invent or assert legal conclusions; defer to counsel.
- ❌ Do not publish a privacy policy or consent text without legal approval.
- ❌ Do not enable AI on raw customer PII before redaction + consent + sign-off.
- ❌ Do not edit code/schema as part of this task.
