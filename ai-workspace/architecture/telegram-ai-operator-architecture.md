# Telegram AI Operator — architecture & product roadmap (TELEGRAM-AI-OPERATOR-DOCS-1)

**Status:** architecture / product planning doc — **PLANNED, docs-only. No code, no Telegram runtime, no schema,
no API contract changed.** **Snapshot:** 2026-06-10 · dev @ `b59d4ae`.

**Owner direction:** Telegram may matter *more* than web-only AI, because realtors live in Telegram/phone
workflows more than in CRM screens. This makes the **Telegram AI Operator a priority product direction** — a fast
operational interface for Comisio CRM, not a standalone chatbot.

This document is the single source of truth for *where Telegram AI is going*. It complements:
- `ai-workspace/architecture/ai-controller-architecture.md` (the AI platform + admin control plane);
- `ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md` (the AI Runtime execution layer);
- `ai-workspace/decisions/telegram-mini-app-architecture.md` + `telegram-delivery-mode.md` (existing Telegram surface).

**Redaction rule:** no secrets, tokens, provider keys, prompts, or raw provider payloads appear in any Telegram/AI
surface (bot replies, admin, logs, or these docs).

> **What exists today (for boundary clarity, NOT changed by this task):** the Telegram bot is a command/webhook
> integration (`backend/src/controllers/telegram.controller.ts` + `services/telegram.service.ts`) with actions like
> create-lead, today, stats, schedule-showing, and a **synchronous** `lead_parsing` (`parseLeadTextFromTelegram` →
> `parseLeadText`, charges 1 Comisio Coin directly). The **AI Runtime** (queue/worker/job-API, exactly-once billing,
> `ai_insights` cache, `providerCostUsd` ledger, provider budget guard, kill switches, soft admin controls,
> AI Controller shell) already exists for async/billable/generative tasks. The Telegram AI Operator described here
> builds on these — it does **not** rewrite the existing synchronous `lead_parsing`.

> **Current-state update (2026-06-18, beyond the 2026-06-10 snapshot above):**
> - **Parser-first, then AI fallback.** Inbound text runs the **deterministic parser first** (fast, low-cost, no provider call). On parser failure / low confidence it falls back to the backend **AI classification** (draft-only). Confirm-before-save is unchanged: AI may create/update a **draft only**; an actual CRM entity is created **only** after the explicit **«✅ Создать»** tap.
> - **Visible processing labels — implemented & live on the staging bot in `084dfb4`** (`rielt_crm_bot`, image `dev-084dfb4`): `⚡ Быстрый разбор` (deterministic) and `🧠 ИИ-анализ` (AI fallback) are rendered on lead/task drafts. The combined `⚡ + 🧠 Быстрый разбор + ИИ-улучшение` label is a **planned follow-up** (only once real enrichment ships, **not** current full enrichment); today the enrichment button is an **honest placeholder** — `🧠 ИИ-улучшение подключим следующим шагом` (draft is saved as-is). Real AI enrichment is future debt **AI-DRAFT-ENRICHMENT-1**. Other known follow-up debt: **PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1**, **PENDING-ACTION-NEW-MESSAGE-UX-1**, **CLIENT-CANDIDATE-RANKING-CLEANUP-1**.
> - **Voice ingestion path exists** (voice → STT transcription → text → parser / AI fallback → draft). STT is **OpenAI Whisper** in the backend and **requires `OPENAI_API_KEY`**. On **staging today `OPENAI_API_KEY` is missing**, so voice transcription is not configured and voice fails (future block **OPENAI-VOICE-STAGING-ENABLE-1**). Anthropic / EU Gateway can analyze the resulting **transcript text** but are **not** a direct audio-transcription (STT) provider.
> - **Text model routing (MODEL-ROUTER-2):** the backend AI useCases (`lead_parse`/`task_parse`/`message_reply`) resolve provider/model from the Admin AI Providers config; the bot still makes **no direct provider call**. See `ai-controller-architecture.md`.

---

## 1. Product positioning

**AI does not replace the CRM; AI removes friction from CRM usage.**

- **Telegram is an input/control surface, not the source of truth.** It is where the realtor talks, dictates, snaps
  photos, and taps confirm — on the go.
- **Web CRM remains the source of truth:** database, dashboard, admin controls, analytics, AI Controller, structured
  workflows. Anything Telegram does ultimately lands as a structured CRM record in the web CRM.
- **AI actions must produce structured DRAFTS and CONFIRMED CRM writes, not free-form chat output.** The Operator is
  not a conversational toy: every meaningful effect is a reviewable draft → an explicit confirmation → a safe write.
- Division of labour:
  - **Web CRM** — source of truth, depth, structure, admin/AI control plane, analytics.
  - **Telegram** — fast capture, voice/text/photo, confirm-before-save, quick on-the-go actions.
  - **AI** — intent understanding, structured extraction, draft action creation, description/follow-up generation,
    business-context layer; routed through **AI Runtime** for billable/generative tasks.

---

## 2. User workflows / wow scenarios

Each scenario ends in a **draft + inline buttons** (Create / Edit / Cancel or variant). Nothing writes silently.

**A. Text-to-task** — “Завтра в 12 напомни позвонить Анне по квартире на Чистопольской”
→ draft `create_task`: title, dueAt (parsed date/time), linked client (if confidently matched), linked property
(if confidently matched). Buttons: **Создать / Изменить / Отмена**. Cheap/rules-based when parseable.

**B. Voice-to-task** — voice → transcription → intent detection → draft task → confirmation → CRM write.
Voice transcription carries higher cost → governed by a future cost/model policy (plan-included or premium).

**C. Forwarded lead parsing** — realtor forwards a client message. AI extracts (only what is present): name, phone,
deal type, budget, district/location, property type, rooms, pets/children constraints, move-in/timing,
urgency/hotness, **missing questions**, suggested next step. Action: **create client draft / update existing client /
cancel**. (Conceptually related to the existing `lead_parsing`, but the Operator version produces a confirmable draft
with richer fields — it does not change the existing synchronous endpoint.)

**D. Add property from photos + text** — photos + short text → property draft: photos attached, type,
location/address/district, price, deposit, conditions, pets, availability, notes, **missing fields**. Action:
**create property / edit / generate description / cancel**.

**E. Generate 3 property descriptions** — three variants: (1) short Telegram version, (2) marketplace/sales version,
(3) premium/calm version. Buttons: **Выбрать 1 / 2 / 3 / Перегенерировать / Изменить вручную**. The selected text is
saved to the property draft/card **after confirmation**.

**F. Create showing / visit / departure task** — “Завтра в 15:30 выезд на объект Чистопольская с Анной”
→ draft: type (showing|visit), client, property, date/time, reminder, travel buffer (if provided). Actions:
**создать событие / создать задачу / изменить / отмена**.

**G. Travel buffer / departure time** — **MVP:** manual buffer (“заложи 40 минут на дорогу”). **Future:** map-based
ETA if route/address integration is added. Staged roadmap only — **no current map integration assumed**.

**H. Add note / update client memory** — “Запомни по Илье: не любит первые этажи, готов смотреть в субботу”
→ draft: linked client, note, extracted preferences, optional update to client requirements. Confirm before write.

**I. Daily digest in Telegram** — morning summary: overdue tasks, clients needing follow-up, showings today, new
matching opportunities, top actions. **Planned, not implemented in this task.** Should reuse the AI Runtime
insight/cache pattern (read-only on open; generation is scheduled/explicit, billable per policy).

**J. Future matching from Telegram** — “Подбери Анне варианты” / “Кому подходит новый объект?” → calls the future
**Smart Matching / AI Matching** layer, **not** a separate Telegram-only algorithm. Telegram is just the entry point.

---

## 3. Intent taxonomy

Each intent classified by execution tier: **rules** (deterministic, free) · **cheap-AI** (small model, plan-included)
· **runtime** (normal AI Runtime billable/generative) · **premium/bulk** (heavy/bulk, add-on later).

| Intent | Input example | Required fields | Optional fields | Confirm? | Tier |
|---|---|---|---|---|---|
| `create_task` | “напомни завтра в 12 позвонить Анне” | title, dueAt | clientId, propertyId, reminder | yes | rules → cheap-AI fallback |
| `update_task` | “перенеси задачу по Анне на пятницу” | taskRef, change | — | yes | rules → cheap-AI |
| `create_client` | (forwarded lead / “добавь клиента …”) | name OR phone | budget, district, type, rooms, prefs | yes | runtime (parse) |
| `update_client` | “у Ильи бюджет до 8 млн” | clientRef, change | — | yes | rules → cheap-AI |
| `parse_lead` | forwarded message block | rawText | (extracted fields) | yes (draft) | runtime |
| `add_note` | “запомни по Илье: …” | clientRef, note | extracted prefs | yes (light) | rules → cheap-AI |
| `create_property` | photos + text | type, location | price, deposit, conditions, pets, photos | yes | runtime (extract) |
| `update_property` | “цена по Чистопольской 7.5” | propertyRef, change | — | yes | rules → cheap-AI |
| `generate_property_description` | “сделай описание” | propertyRef/draft | tone/variant | yes (select) | runtime (generative) |
| `create_showing` | “завтра 15:30 показ с Анной” | dateTime | clientId, propertyId, buffer | yes | rules → cheap-AI |
| `set_travel_buffer` | “заложи 40 минут на дорогу” | minutes | eventRef | yes | rules |
| `prepare_followup` | “подготовь follow-up по Анне” | clientRef | context | yes (select) | runtime (generative) |
| `match_objects_for_client` | “подбери Анне варианты” | clientRef | filters | yes (view) | runtime → premium for bulk |
| `match_clients_for_property` | “кому подходит объект?” | propertyRef | filters | yes (view) | runtime → premium for bulk |
| `daily_digest` | (scheduled / “сводка”) | userId, date | — | n/a (read) | runtime (cached) |
| `unknown` / `needs_clarification` | unparseable / ambiguous | — | — | ask question | rules |

Notes: prefer **rules first**, fall back to **cheap-AI**, escalate to **runtime** only for genuine extraction/
generation; **bulk/mass** variants are premium and limited. Field extraction must use only the user's message — never
invent names/prices/objects.

---

## 4. Confirm-before-save safety model (mandatory)

Rules:
- **AI never silently writes important CRM records.**
- AI produces a **draft action** (structured, typed by intent).
- The user **confirms via Telegram inline buttons** before any write.
- The user can **edit** (adjust fields) or **cancel**.
- Low-risk actions (e.g. add-note, set-buffer) may be streamlined later but **stay auditable**.
- Dangerous/ambiguous actions **require clarification**.
- If confidence is low → ask a follow-up question or show action options (don't guess-and-write).

Draft lifecycle:
```
input_received → interpreted → draft_created → awaiting_confirmation
  → confirmed → crm_write_success
  → (cancelled | expired | failed)
```
- `awaiting_confirmation` drafts **expire** (TTL) so stale taps don't write unexpected records.
- A draft is **not** a CRM record; only `crm_write_success` mutates the source of truth.
- `cancelled` / `expired` / `failed` drafts **never** count as a completed (billable) CRM action.
- Every confirmed write is **audited** (actor, intent, before/after, source=telegram).

### 4a. Ambiguous entity linking (✅ TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1, 2026-06-10)

A reusable, **entity-agnostic** foundation (`telegram-bot/src/ambiguousLinking.js`) for linking an entity to a
draft when the lookup is ambiguous — **never a silent wrong link**:
- `entityType` today = **client**; `ENTITY_LINK_FIELDS` already maps **property / deal / lead / task / user** →
  payload id/name fields, so new entities reuse the flow without rewriting it.
- Flow: `candidates → choose → apply`. One confident match links directly; **multiple → ask** (inline keyboard);
  none → no link («Без привязки» also available).
- Namespaced callbacks `link:select|none|cancel:<draftId>:<entityType>[:<candidateId>]` (action-allowlisted,
  ≤64-byte guarded, safe-parsed). Cancel cancels the **whole draft** (safer/consistent). Invalid candidate →
  re-prompt (ambiguity stays pending). **Confirm is blocked while an entity link is unresolved** (no write).
- Candidate labels are **privacy-safe**: masked phone + optional @username; never raw backend fields; capped count
  (6) with a "refine your query" hint when truncated.
- Reusable across future messenger/channel adapters (Telegram, MAX). A FUTURE **AI-powered** entity resolver MUST
  run through AI Runtime (`source=telegram`/`source=messenger`) and appear in Admin AI Finance — never a bot-side
  provider call.

### 4b. Channel taxonomy (where this lives in the product)
- **Operational messenger contours** (work interface, Draft Actions): **Telegram** (live), **MAX** (planned).
- **Inbound lead channels** (capture only): WhatsApp, Instagram, Meta Lead Ads, website forms, Avito.
- **B2B CRM sync layer** (separate concern): Bitrix, amoCRM.
The ambiguity/Draft-Action model is channel-reusable; CRM remains the source of truth across all of them.

---

## 5. Architecture boundaries (proposed future flow)

```
Telegram input (text / voice / photo / forward)
  → Bot gateway / handler            (existing telegram surface; validates, no provider call)
  → Intent detection / command parser (rules first; cheap-AI fallback)
  → Draft Action service             (typed draft, confidence, missing-fields, TTL)
  → [optional] AI Runtime task       (generative/billable: parse_lead, descriptions, follow-up, matching, digest)
  → Confirmation UI in Telegram      (inline buttons: confirm / edit / cancel)
  → CRM domain service write         (the SAME backend services the web CRM uses)
  → audit / usage / result message
```

Hard boundaries:
- **The Telegram bot does NOT directly call the provider.** Generative/billable work goes through **AI Runtime**
  (queue → worker → runner → `requestClaudeJson`), exactly like `weekly_report`.
- **The Telegram bot does NOT write complex records without a confirmed draft.** Drafts → confirm → domain write.
- **Domain writes go through backend CRM services** (one write path, shared with web CRM; no bespoke Telegram writes).
- **AI Runtime handles billable/generative tasks**; deterministic actions stay **cheap/rules-based**.
- **CRM remains the source of truth.** Telegram never holds authoritative state.
- New Telegram AI taskTypes follow the AI Controller platform rules: cost policy · model policy · permissions ·
  result cache strategy · admin visibility · safe error mapping · tests (see `ai-controller-architecture.md` §3).
- The existing **synchronous `lead_parsing`** stays as-is; new generative tasks are added via AI Runtime, not bolted
  onto the synchronous path.

### 5a. Runtime reliability & non-silent UX (✅ TELEGRAM-RUNTIME-RELIABILITY-1, 2026-06-10)

The bot must never appear "frozen/silent". Two distinct silence classes are handled:
- **Runtime/network** (can't reach `api.telegram.org`, polling fails): NEW in-memory `telegram-bot/src/runtimeHealth.js`
  records Telegram-API / backend / polling / sendMessage / update signals with a **safe classified error code**
  (UND_ERR_CONNECT_TIMEOUT / ENOTFOUND / ECONNRESET / ETIMEDOUT / TELEGRAM_401·409·429 / …) and **token redaction**;
  `snapshot()` → status `ok|degraded|down`. Hooked into `tg()`/`crm()`/the poll loop; **startup diagnostics** check
  getMe + backend `/api/health` (token printed **masked only**); polling-error logs are throttled. Optional safe
  endpoint **GET /health** + **/health/telegram** (opt-in via `BOT_HEALTH_PORT`). Observed incident:
  `api.telegram.org` connect-timeout while general internet worked — now diagnosable.
- **Product/state silence**: a **state-aware** guard re-prompts when the user types while the bot is awaiting an
  ambiguity selection (also blocks an accidental AI lead-parse Coin spend), and a **capability fallback** answers
  non-actionable/non-text messages instead of going quiet.

Decision (Option A): the existing **AI free-text lead intake** (`handleIntakeLead` → `/bot/parse-lead`) is kept
unchanged — lead-from-text already works via AI; a deterministic Draft-Action lead intake is a separate planned task
(TELEGRAM-PARSE-FORWARDED-LEAD-1). No provider/tokens/ledger were added by the reliability layer. Follow-ups:
AI-CONTROLLER-TELEGRAM-RUNTIME-STATUS-1 (surface bot health in the admin AI Controller / a Bot Status card),
watchdog/restart/alerting.

### 5b. Standalone runtime & egress portability (✅ TELEGRAM-BOT-RUNTIME-PORTABILITY-1, 2026-06-10)

The `telegram-bot/` workspace is **deployable as a standalone Node service** — it only requires its own `./` modules
+ `dotenv` (no backend/monorepo coupling), runs directly (`node src/bot.js`, no build), and has its own
`telegram-bot/Dockerfile`. So **Comisio backend/frontend/db stay unchanged** and only the bot moves to a stable,
**low-latency egress** where `api.telegram.org` is reliably reachable (the earlier silence was a Telegram-only egress
timeout, IPv4+IPv6). It needs outbound HTTPS to Telegram + the backend (`CRM_API_URL`, with `x-telegram-bot-secret`),
DNS for both, **IPv4 reachability** (use `--dns-result-order=ipv4first` if IPv6 is flaky), and **no inbound webhook**
(long-poll). **Only ONE instance may poll per `BOT_TOKEN`** (duplicate → 409; startup warns; distributed lease is the
future TELEGRAM-ACTIVE-PASSIVE-RUNTIME-1). **Latency must be measured before/after** the move via
`telegram-bot/scripts/measure-latency.js` (read-only, never prints secrets). Full operational/rollback steps:
`ai-workspace/qa/telegram-bot-standalone-deployment-runbook.md`. Reliability follow-ups: TELEGRAM-OUTBOX-RETRY-1,
TELEGRAM-INBOX-EVENT-LOG-1, TELEGRAM-RUNTIME-WATCHDOG-1, TELEGRAM-EGRESS-FALLBACK-1.

**✅ DONE (2026-06-11, TELEGRAM-BOT-EU-RUNTIME-DOCS-1):** the **staging** bot is now LIVE on the EU/Amsterdam server
(`comisio-telegram-bot-staging`, health `127.0.0.1:3001`, → `https://staging.evometr.ru/api`); old RU pollers stopped;
health `ok`, response instant. Canonical operational runbook: `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md`.
Future prod = `comisio-telegram-bot-prod` (separate token, port 3002, → `https://comisio.ru/api`) running in parallel
— never reuse the staging env/token.

---

## 6. Cost / margin philosophy

Detailed optimization is a later task (Cost Policy), but the architecture must classify operations now:

**Free / rules-based (no AI charge):**
- simple text-to-task when parseable; add note; match-score *display*; cached result viewing;
  confirming/cancelling drafts; basic reminders.

**Included AI package (counts against a plan allowance):**
- voice-to-text (when included/limited by plan); lead parsing; property description generation; follow-up draft;
  daily digest; AI-matching *explanation*.

**Premium / add-on (heavy/bulk, limited):**
- bulk property descriptions; mass lead parsing; automatic matching across many clients/properties; heavy voice
  usage; agency-level daily reports; campaign personalization.

Rules:
- **Do not expose token-based microcharging as the primary UX.** Show “AI-действия включены в тариф”, not raw tokens.
- **Cached views do not charge.**
- **Failed/cancelled/expired drafts do not charge** as completed CRM actions.
- Heavy/bulk tasks **need limits**.
- Future **Model Policy / User AI Policy / Cost Policy** control margins per intent/taskType/user/tariff. Provider
  cost is still tracked internally (`providerCostUsd` on the ledger) for margin analytics — never shown as the UX.

---

## 7. Non-greedy UX principles

- Basic CRM convenience should **feel included**.
- The user should **not** feel charged for every small button.
- AI is presented as **assistant value**, not a token vending machine.
- AI-package limits must be **understandable** (“N AI-действий в месяц по тарифу”).
- Premium costs correspond to **heavy/bulk automation**, not normal daily usage.
- **Always show value before asking for upgrades** (let them feel the wow, then offer more capacity).

---

## 8. Integration with existing AI Runtime / AI Controller

- **AI Runtime** remains the execution layer for billable/generative Telegram tasks (same queue/worker/billing/
  budget-guard/insights as `weekly_report`). No second AI engine for Telegram.
- **AI Controller** (admin) later surfaces Telegram AI:
  - usage by taskType (incl. Telegram-originated intents);
  - provider cost; user/plan limits; failed jobs; budget-blocked jobs; top intents.
- **Model Policy** (later) chooses cheap/normal/strong model per intent/taskType.
- **User AI Policy** (later) limits Telegram AI per user/team/plan.
- Telegram-originated jobs should carry a `source=telegram` marker (and intent) so the AI Controller can filter/segment
  — to be designed when the first runtime-routed Telegram intent ships (no schema change in this docs task).

---

## 9. Implementation roadmap (staged)

**Wave 0 — docs / architecture** ✅
- TELEGRAM-AI-OPERATOR-DOCS-1 ✅.

**Wave 1 — safe operational input**
- **Confirm-before-save draft flow** ✅ **TELEGRAM-DRAFT-ACTION-FLOW-1 (2026-06-10)** — the reusable foundation:
  pure `telegram-bot/src/draftActions.js` (intent registry · in-memory store + 30-min TTL · namespaced `draft:<action>:<draftId>`
  callbacks · lifecycle handlers · non-sensitive usage hook), wired into `bot.js` (draft callback branch + dev-gated
  `/draft_test_task` NO-OP demo; no provider call, no CRM write). In-memory storage; persistent `DraftAction` model is
  a documented additive follow-up. Real intents below plug into the registry.
- Text-to-task ✅ **TELEGRAM-TEXT-TO-TASK-1 (2026-06-10)** — first real intent: rules-based parse (`telegram-bot/src/textToTask.js`) →
  `create_task` draft (`taskIntent.js`) → confirm → CRM write via additive bot endpoints `POST /bot/tasks` + `GET /bot/clients/search`
  (no provider, no tokens, no ledger; client linking with a safe choose-flow for multiple matches; no schema change).
- Add note · Parse forwarded lead · Unknown/clarification flow — **next** (TELEGRAM-ADD-NOTE-1, TELEGRAM-PARSE-FORWARDED-LEAD-1,
  TELEGRAM-CREATE-SHOWING-1). parse_lead is AI-powered → MUST go through AI Runtime with `source=telegram`.

> **Finance rule (locked):** a Telegram intent that is rules-based (e.g. text-to-task) is NOT billable and writes NO
> AiUsageLedger row. The moment a Telegram intent uses the provider (voice transcription, lead parsing, descriptions,
> matching), it MUST run as an AI Runtime job carrying a `source=telegram` marker so Admin AI Finance shows
> taskType / source / user / providerCostUsd / providerCostRub / tokens / model / credits. No bot-side provider calls;
> no hidden costs; no fake finance rows.

**Wave 2 — voice + property creation**
- Voice-to-task · Add property from photos + text · Generate 3 property descriptions · Choose/save description ·
  Create showing/visit · Manual travel buffer.

**Wave 3 — matching + proactive assistant**
- Match new property → clients · Match client → properties · Telegram daily digest · Post-show follow-up ·
  Suggested client message. (Reuses the future Smart Matching layer + AI Runtime cached insights.)

**Wave 4 — platform controls**
- Telegram AI usage in AI Controller · Model Policy · User AI Policy · Cost Policy · Margin analytics · Audit trail ·
  Agency-level limits.

Each wave item becomes its own task (tests-first, AI-Runtime-routed for billable/generative, confirm-before-save).

---

## 10. Demo narrative (sales)

> Риэлтор приехал на объект, скинул фото и голосовое в Telegram. Comisio создал черновик объекта, предложил
> 3 описания, сохранил выбранное, нашёл клиентов, кому объект подходит, и предложил отправить подборку.

Framing: **CRM operations through Telegram**, not chatbot entertainment. The realtor never leaves the field; the
structured records, photos, descriptions, and matches all land in the web CRM (the source of truth) after a single
tap of confirmation.

---

## 11. Risks / caveats & mitigations

| Risk | Mitigation |
|---|---|
| Voice transcription cost | cost/model policy; plan-included with limits; premium for heavy use |
| Hallucinated fields | extract only from the user's message; confidence thresholds; show missing-fields; confirm-before-save |
| Ambiguous client/property matching | require confident match else ask; show options; never auto-link on low confidence |
| Accidental writes without confirmation | mandatory draft → confirm; draft TTL/expiry; no silent writes |
| Duplicate clients/properties | duplicate detection on confirm; “update existing vs create new” choice |
| Telegram media handling/storage | bounded media handling; reuse existing storage; size/type limits |
| Privacy & consent | only user-provided data; no PII in logs/admin; redaction discipline |
| Rate limits | per-user/plan throttles; reuse existing limiter patterns |
| Spam / abuse | per-user limits; budget guard; admin soft controls/emergency stop |
| Overusing expensive models | Model Policy picks cheap by default; premium gated |
| User trust if AI errs | confirm-before-save; easy edit/cancel; audit; safe fallbacks; no raw provider output in UI |

All mitigations inherit the AI platform rules: AI Runtime routing, no provider call on render, billing only on
confirmed/succeeded actions, admin controls can only narrow (env is the hard switch).

---

## 12. Related documents
- `ai-workspace/architecture/ai-controller-architecture.md` — AI platform + admin control plane + platform rules.
- `ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md` — AI Runtime execution layer history.
- `ai-workspace/decisions/telegram-mini-app-architecture.md`, `telegram-delivery-mode.md` — existing Telegram surface.
- `ai-workspace/qa/ai-runtime-production-rollout-checklist.md` — rollout/operating runbook (applies to Telegram AI taskTypes too).
