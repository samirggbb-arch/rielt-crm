# TELEGRAM-DEMO-SCENARIO-1

A scripted, reliable 5-minute Telegram AI demo: messy realtor message → AI structured draft (or safe
clarification) → confirm-gated CRM action → result visible in CRM.

## 1. Safety status
Documentation/runbook only. **No** code/bot/runtime/prompt/schema/migration/auth/AI-billing change.
Telegram-bot tests **300/300**, typecheck clean. **No live Telegram action performed here** (no bot/token
access from this environment) — live steps below are for the owner. **Never use the production bot for the
first rehearsal.**

## 2. Current Telegram AI capabilities (verified)
Inbound text runs a **single-owner pipeline** (one message = one owner). Deterministic handlers run first; the
AI fallback runs ONLY if all decline:
1. **task** — verb + date/time (e.g. «напомни завтра в 18 позвонить…») → task draft.
2. **lead** — name + phone (incl. messy/forwarded) → lead draft («Создать лида?»).
3. **note** · 4. **showing** — «показ/просмотр» + date/time + client → showing draft · 5. **update_client**.
6. **AI fallback** (`classify-intent` backend) — classifies remaining text → lead draft / clarification.

**All CRM writes are confirm-gated** — the bot shows a draft card; nothing is written until the user taps
**✅ (Сохранить/Создать)**. Vague input → **clarification only** (no draft, no «✅», no write). The AI never
auto-writes (server-side re-validation forces `requiresConfirmation`).

AI-fallback copy (exact): lead draft → *«Я распознал заявку через ИИ. Проверьте данные перед созданием.»* ·
missing fields → *«Я понял, что это может быть лид, но не хватает имени и телефона. Напишите, пожалуйста: имя
клиента и номер.»* · vague/low-confidence → *«Не уверен, что правильно понял. Напишите, пожалуйста, что нужно
сделать: создать лида, задачу или показ.»*

**⚠️ Reliability tip:** the **deterministic** parsers (task/lead/showing) are pure — they work even if the AI
gateway is degraded (`eu-ai-gateway` was observed unhealthy). The **AI fallback** needs the backend gateway.
→ For a rock-solid live demo, craft messages so the **deterministic** handler owns them (include a name+phone /
a clear verb+date). Use the vague message to showcase safe clarification (works regardless of the gateway).

## 3. Demo objective
Show a realtor: forward a messy client message → Comisio extracts the details, asks to confirm, saves a clean
CRM record. *"Nothing gets lost, nothing gets written without your tap."*

## 4. Demo environment recommendation
- **Primary (recommended): STAGING** — `@rielt_crm_bot` → `staging.evometr.ru`. Minimal setup; the Telegram
  flow **creates new** records live, so you don't strictly need pre-seeded data.
- **Richer (optional): LOCAL** — run the local backend + a local telegram-bot against the **local dev DB**
  (which has the `DEMO-SEED-DATA-1` data, incl. `[DEMO] Тимур Закиров`) to also demo *linking to an existing
  client*. More setup; fully isolated.
- **❌ Never** the production bot (`@Comisio_bot`/`comisio.ru`) for the first rehearsal (owner-approval only).
- **Linking to seeded data:** linking a showing/task to the existing `[DEMO] Тимур Закиров` only works where
  that data lives. The seed is **local-only** (the seed guard blocks non-local DBs). So: on **staging** the
  demo creates fresh records; for *existing-client linking*, use the **local** option (or deliberately seed a
  dedicated demo DB — never prod).

## 5. Demo user / account
- CRM login (local seed): **demo@bieltcrm.ru / Demo1234**.
- The Telegram account you message from must be **linked** to that CRM user (via the bot's /start link flow) so
  drafts/writes land in the demo user's CRM. On staging, link to a staging account first.

## 6–9. The three scripted messages (input → output → action → verify → narration)

### A. Strong lead (deterministic — reliable)
1. **Message:** `Тимур Закиров, +7 917 300 30 03 — хочет снять 2к в аренду до 85к, Чистопольская/центр, можно завтра после 18:00`
2. **Expected Telegram output:** a **lead draft card** «Создать лида?» with name = *Тимур Закиров*, phone = *+79173003003*, intent **Аренда**, budget *85 000*, rooms *2*; buttons **✅ Сохранить / ✏️ Изменить**.
3. **Owner action:** tap **✅ Сохранить**. (Tap again → «уже обработано», no duplicate.)
4. **CRM verify:** Clients → new client *Тимур Закиров* appears (with phone/budget); inbox event logged.
5. **Narration:** *"A client texts a wall of details. One forward, one tap — clean lead in the CRM. No copy-paste, nothing lost."*

### B. Task (deterministic)
1. **Message:** `Напомни завтра в 18:00 позвонить Тимуру по аренде на Чистопольской`
2. **Expected output:** a **task draft card** — title «позвонить Тимуру по аренде на Чистопольской», due **tomorrow 18:00**; **✅ Создать** / cancel.
3. **Owner action:** tap **✅**.
4. **CRM verify:** Tasks → the task appears under tomorrow with the right time/title.
5. **Narration:** *"Operational follow-ups become real tasks with a due time — your day plans itself."*

### C. Vague (clarification only — safe, gateway-independent)
1. **Message:** `ну там короче клиент вроде что-то хотел`
2. **Expected output:** **clarification only** — *«Не уверен, что правильно понял. Напишите, пожалуйста, что нужно сделать: создать лида, задачу или показ.»* **No draft, no «✅ Сохранить», nothing written.**
3. **Owner action:** none (this is the point).
4. **CRM verify:** Clients/Tasks unchanged — **no junk created**.
5. **Narration:** *"And when a message is unclear, Comisio doesn't guess and doesn't pollute your CRM — it just asks. Safe by design."*

### (Optional D) Showing — existing client (local option only)
`Покажи Тимуру 2к на Чистопольской завтра в 18:30` → showing draft linked to the existing client → confirm →
appears on the deal/showings. *Use only on the local seeded env where `[DEMO] Тимур Закиров` exists.*

## 10. Sales narration (full 5-min arc)
Open with the pain ("leads come as messy chat, easy to lose") → **A** (messy → clean lead, one tap) →
**B** (task with due time) → **C** (vague → safe clarification, no junk) → close: *"Telegram → CRM in one tap,
with mandatory confirmation. Fewer lost leads, faster follow-up, zero garbage data."*

## 11. Troubleshooting
- **AI asks the wrong clarification / draft missing a field** → re-send with the missing piece explicit (name+phone for a lead). Prefer the deterministic phrasing in A/B (they don't depend on the AI gateway).
- **Confirmation button not visible** → it's a vague/unsupported result (clarification) — that's expected for C; for A/B ensure name+phone / verb+date are present.
- **CRM record not created after ✅** → check the Telegram account is **linked** to the demo CRM user; check the bot's `/health` (`pollingActive true`, no `TELEGRAM_409`); check the right CRM env is open (staging vs local).
- **Bot not responding** → on staging only, confirm `comisio-telegram-bot-staging` health `:3001` (`status ok`, `pollingActive true`); **do not** restart prod or touch RU/EU runtime. A brief 409 right after a restart self-clears.
- **AI fallback errors (gateway)** → vague still clarifies safely; for the lead, use the deterministic message A.

## 12. What NOT to show yet
- The production bot for a first rehearsal. · The standalone Calendar as deal-aware (it's task-based). ·
  AI auto-creating tasks/showings/clients (only lead is AI-draftable today; others → clarification). ·
  Existing-client linking on an env that lacks the seed.

## 13. Next recommended task
**DASHBOARD-DEMO-METRICS-1** (make the dashboard read as a live cockpit with the seeded data), then first
realtor outreach.

## Checks run
`npm --prefix telegram-bot test` → **300/300** · `npm --prefix telegram-bot run typecheck` → clean ·
`git diff --check` → clean. No code changed (runbook/doc only).
