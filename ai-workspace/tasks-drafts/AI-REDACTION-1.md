# AI-REDACTION-1

**Priority:** P0
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19); previously listed P1 in product-roadmap
**Status:** DRAFT — not started

## Why this matters
The AI path sends data to the EU gateway → Anthropic, a cross-border transfer of Russian personal data (152-FZ concern). Minimizing raw PII (full names, phone numbers, exact addresses, emails) sent off-shore reduces legal exposure and data-leak blast radius while preserving the product's AI value. Redaction is a concrete, implementable control that supports LEGAL-152FZ-PRIVACY-1.

## Current verified state
- EU gateway forwards lead/task/message/voice payloads to the provider (`ai-workspace/decisions/ru-core-eu-ai-gateway-architecture.md`).
- AI use-cases (`AiProviderConfig.useCase`): `voice_transcription | lead_parse | task_parse | message_reply`.
- No redaction layer exists today; raw text is sent.
- Deterministic parsing/normalization happens server-side around the AI call (must not be degraded).
- Schema privacy notes already state no raw prompt text / provider payloads are persisted (jobs/insights store sanitized data).

## Scope
- Introduce a redaction step that replaces/withholds raw PII before EU-gateway/Anthropic calls **where feasible per use-case**.
- Preserve a local mapping so useful fields are **merged back** into the result after the AI returns (e.g., placeholder → real phone/name).
- Ensure deterministic (regex/rule-based) parsing still runs locally on the raw input so accuracy is not degraded by redaction.
- Per-use-case policy (voice transcription may be infeasible to redact pre-call; document the decision).

## Out of scope
- Legal determination of what *must* be redacted (LEGAL-152FZ-PRIVACY-1).
- Changing the AI provider or gateway architecture.
- Persisting additional PII anywhere.

## Implementation plan
1. **Classify** each use-case by redaction feasibility:
   - `lead_parse` / `task_parse` / `message_reply`: text → tokenize PII (names, phones, emails, exact addresses) into placeholders before the call.
   - `voice_transcription`: raw audio → transcription inherently needs content; document why pre-call redaction may not apply and what mitigations exist.
2. **Redaction map:** build an in-memory map (placeholder ↔ original) scoped to the single request; never persist it.
3. **Merge-back:** after the AI result returns, substitute placeholders back with originals locally so downstream CRM writes keep real values.
4. **Deterministic-first:** run existing rule-based extraction on the RAW input locally; only the AI-bound copy is redacted, so deterministic accuracy is unchanged.
5. **Guardrails:** ensure no redaction map or raw PII is logged or sent to the gateway.
6. **Tests:** verify redacted payloads contain no PII patterns; verify merge-back restores correct values; verify parsing accuracy unchanged on a fixture set.

## Acceptance criteria
- For redaction-eligible use-cases, gateway-bound payloads contain no raw names/phones/emails/exact addresses (verified by pattern scan).
- Merge-back restores original values in the final CRM result.
- Deterministic parsing accuracy on the fixture set is unchanged vs. pre-redaction baseline.
- Redaction map is request-scoped and never persisted or logged.
- Voice-transcription decision documented with rationale.

## Tests / checks
- Unit: redactor replaces PII patterns; merge-back is exact inverse.
- Contract: scan outbound gateway payload fixtures for PII patterns → none present.
- Regression: parser output on fixtures identical before/after redaction.
- Log scan: no PII / no redaction map in logs.

## Rollback plan
- Feature-flag the redaction layer; disabling it reverts to current passthrough behavior with no data migration.

## Risks
- Over-redaction breaking AI quality (e.g., model needs some context) — tune per use-case; measure on fixtures.
- Placeholder collisions / incorrect merge-back → wrong CRM data; mitigate with unique tokens + tests.
- Voice path cannot be fully redacted pre-call — document residual risk for LEGAL-152FZ-PRIVACY-1.

## Dependencies
- Informs/required-by LEGAL-152FZ-PRIVACY-1 (one of the mitigations counsel will weigh).
- Touches AI runtime / gateway client code (implementation phase, not now).

## Do-not-do list
- ❌ Do not degrade deterministic parsing (run it on raw input locally).
- ❌ Do not persist the redaction map or raw PII.
- ❌ Do not log PII or placeholders-with-originals.
- ❌ Do not change the gateway architecture or provider as part of this task.
