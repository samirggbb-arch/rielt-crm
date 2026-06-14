# Notion Roadmap Import Plan — Comisio (NOTION-ROADMAP-IMPORT-PLAN-1)

**Date:** 2026-06-14 · Companion to `project-structure-audit-1.md`. Documentation only.
Use this to (re)build the **"Comisio — Master Roadmap"** Notion DB so it matches the real repo state.

---

## 1. Database schema — "Comisio — Master Roadmap"

**Properties (fields):**
| Field | Type | Values / note |
|---|---|---|
| Task | Title | task/block name (e.g. `TELEGRAM-AI-SHOWING-INTENT-1`) |
| Status | Select | `Done` · `In Review` · `Next` · `In Progress` · `Deferred` · `Backlog` · `Obsolete` |
| Block | Select | `A Foundation` · `B Product foundation` · `C Telegram AI Operator` · `D AI intelligence` · `E Agency/team` · `F Integrations` · `G Prod readiness/sales` |
| Area | Select | `Product` · `CRM` · `AI` · `Telegram` · `Infra` · `Billing` · `Docs` |
| Priority | Select | `P0` · `P1` · `P2` · `P3` |
| Environment | Multi-select | `Dev` · `Staging` · `Prod` |
| Branch | Text | `dev` / `main` |
| Commit | Text | short SHA when Done |
| Evidence | URL/Text | path to QA/closeout doc |
| Result | Text | one-line outcome |
| Next Action | Text | the immediate next step |
| Dependency | Relation/Text | blocking task(s) |
| Closed At | Date | when Done |
| Weekly Mission | Relation | link to Missions DB |

**Rename/cleanup:** drop ambiguous phase tags (`P4.1`, `P5 legacy`) in favor of `Block` + `Area`. **Add views:**
(1) **Board by Status**; (2) **Board by Block**; (3) **This Week** (filter Weekly Mission = current); (4) **Done archive** (Status=Done, sort Closed At desc); (5) **Risk/Infra** (Area=Infra OR Priority=P0).

---

## 2. Rows to add / update

### Done (archive) — set Status=Done, fill Commit/Closed At
| Task | Block | Area | Commit | Env | Result |
|---|---|---|---|---|---|
| TELEGRAM reliability foundation | A | Telegram | 21746a0 | Prod | drafts/audit/inbox/outbox/lease/dup-guard live |
| MAIN-CI-FIX-SWR-MISSING-DEPS-1 | A | Infra | 229c3da | Prod | unblocked Build&Deploy |
| TELEGRAM-AI-INTENT-FALLBACK-1 | C | AI | 7ea025a | Dev | draft-only AI fallback module |
| TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 | C | AI | 457cf76 | Prod | classify-intent endpoint, lead_parsing billing, no migration |
| TELEGRAM-AI-...-VAGUE-TEXT-FIX-1 | C | AI | 09f893c | Prod | no empty AI lead draft |
| TELEGRAM-AI-PRODUCTION-ROLLOUT-1 | C | AI | cad0ed2 | Prod | live + smoke green |
| TELEGRAM-RUNTIME-CANONICALIZE-EU-ONLY-1 | A | Infra | (ops) | Prod | EU-only pollers, RU dups stopped |
| INFRA-BOT-CI-CD-HARDENING-1 | A | Infra | 587bdf9 | Dev | bot CI image + /health provenance |
| TASK-CREATE-MODAL-1 | B | Product | 290ec18 | Dev | modal stays open on error |

### In Review
| Task | Block | Area | Next Action |
|---|---|---|---|
| VERIFY-TELEGRAM-BOT-CI-IMAGE-1 | A | Infra | confirm GHCR `:dev`/`:sha-587bdf9` in Actions/GHCR UI |

### Next
| Task | Block | Area | Priority | Next Action |
|---|---|---|---|---|
| TELEGRAM-AI-SHOWING-INTENT-1 | C | Telegram/AI | P1 | Phase 0 discovery: showing/event model vs reuse task model → STOP for schema decision |

### Deferred / Backlog
| Task | Block | Area | Status | Note |
|---|---|---|---|---|
| INFRA-BOT-LEASE-AUTO-RECLAIM-1 | A | Infra | Deferred | plan in tasks-drafts; do when ops pain |
| TASK-CREATE-MODAL-DASHBOARD-PARITY-1 | B | Product | Backlog | small; toast→inline parity |
| eu-ai-gateway health investigation | A | Infra | Backlog (risk) | separate from poller fixes |
| AI intelligence layer (5 tasks) | D | AI | Backlog | lead analysis / client summary / follow-up / prioritizer / object quality |
| Integrations (Bitrix/amoCRM, MAX/WhatsApp, Meta) | F | Integrations | Backlog | after core stable |
| Monetization P5.0 (tariffs/entitlements) | E | Billing | Backlog | build on AI billing |
| REAL-DEVICE-QA-1 / mobile polish | G | Product | Backlog | physical device pass |

### Obsolete (archive/hide)
- `P4 / P4.1 Telegram UX` (folded into Block C) · `P5 legacy monetization` (superseded by P5.0) · `P3.0/P3.1` (Done) · stale `product-roadmap.md` host/IP references.

---

## 3. Weekly Missions

**Missions DB fields:** Mission (Title) · Week (Date range) · Outcome (Text) · Status · Linked Tasks (Relation) · Success Criteria (Text).

- **This week (2026-06-14 →):** *"Close infra loop & open the AI-operator product frontier."*
  - Linked: VERIFY-TELEGRAM-BOT-CI-IMAGE-1 (confirm GHCR), TASK-CREATE-MODAL-DASHBOARD-PARITY-1 (optional quick win), **start TELEGRAM-AI-SHOWING-INTENT-1 (Phase 0 discovery only)**.
  - Success: CI bot image verified green; showing-intent schema decision made (model vs task) and approved.
- **Next week:** *"Ship showing intent end-to-end (staging green)."*
  - Linked: TELEGRAM-AI-SHOWING-INTENT-1 implement → staging smoke. Success: showing draft confirm-gated, one write on confirm, vague→clarification; staging green.
- **Week +2:** *"First AI intelligence value."*
  - Linked: one of {lead analysis, client summary, follow-up suggestions} as an MVP on the existing classifier/AI-runtime. Success: one AI insight surfaced in-app, billed via existing ledger, no new migration.

---

## 4. Execution calendar logic

- **Plan a day:** pick 1 Weekly-Mission task → break into Calendar Actions (discovery / implement / test / commit / push / smoke). One area per day; never mix infra + product UX.
- **Close a day:** update the task row (Status, Commit, Result, Next Action); if it touched prod, link the rollout block + smoke evidence.
- **Review a week:** move Done rows to archive view; confirm each Done has commit+evidence; roll unfinished into next Weekly Mission; re-rank Backlog. Re-sync `current-status.md` ↔ Notion (current-status is the source of truth for "now").

**Guardrails encoded as rules:** prod/main change ⇒ its own rollout row + smoke; migration ⇒ its own row + owner approval; "Done" requires code+tests+commit+push (+smoke if runtime).
