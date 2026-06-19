# AUTH-PHONE-REGISTRATION-DISCOVERY-1

**Priority:** P3 (discovery)
**Source:** Follow-up from AUTH-EMAIL-VERIFICATION-1 (2026-06-19)
**Status:** DRAFT — discovery only, not started

## Why this matters
Russian realtors often prefer phone-based identity. Phone registration (SMS OTP) could reduce friction and improve deliverability vs email, but it adds an SMS-provider dependency and cost. This is a discovery to decide whether/how, not an implementation.

## Current verified state
- Identity is email-based (User.email unique); email verification flag-gated (AUTH-EMAIL-VERIFICATION-1).
- Clients already store phones; no SMS provider integrated anywhere.

## Scope (discovery only)
- Evaluate SMS OTP providers for RU (cost, deliverability, API, 152-FZ posture).
- Decide identity model: phone-as-primary vs phone-as-secondary/verification.
- Assess schema impact (phone on User, uniqueness, normalization) and migration safety.
- Abuse/cost controls (OTP rate limits, per-number cooldown).

## Out of scope
- Any implementation/migration.
- Yandex OAuth (AUTH-YANDEX-OAUTH-1).

## Implementation plan (discovery)
1. Compare 2–3 RU SMS providers (price/min, webhooks, reliability).
2. Draft identity-model options + trade-offs.
3. Draft schema/migration sketch (additive).
4. List abuse controls + 152-FZ questions for counsel.
5. Produce a go/no-go recommendation.

## Acceptance criteria
- A written recommendation with provider comparison, identity-model decision, schema sketch, abuse controls, and cost estimate.

## Tests / checks
- N/A (discovery/docs).

## Rollback plan
- Docs only.

## Risks
- SMS cost/abuse (OTP pumping); provider lock-in.

## Dependencies
- None for discovery; implementation would need a provider + budget.

## Do-not-do list
- ❌ Do not integrate an SMS provider in this task.
- ❌ Do not change the schema.
- ❌ Do not make legal conclusions — list questions for counsel.
