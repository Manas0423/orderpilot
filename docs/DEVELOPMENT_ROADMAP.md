# DEVELOPMENT_ROADMAP.md

**Project:** OrderPilot
**Version:** 1.0 (derived from PRD v0.2)
**Date:** 12 Dec 2026
**References:** `API_SPECIFICATION.md`, `DATABASE_SCHEMA.md`, `INVENTORY_SYNC.md`, `SECURITY.md`, `ERROR_HANDLING.md`, `TESTING_STRATEGY.md`, PRD v0.2
**Scope:** Documentation only. No application code.

## Table of Contents
1. Scope and Constraints
2. Module Map
3. Milestones
4. Dependency Graph
5. Risk Register
6. Assumptions and Open Questions
7. Definition of Done

---

## 1. Scope and Constraints
- **Team:** 2 developers (Dev A: DB, AI, matching, API logic; Dev B: Next.js UI, route glue, deployment, demo assets). Both write tests for their own modules (PRD §20).
- **Timeline:** 48 hours.
- **Stack:** Next.js 16 App Router, TypeScript, Supabase PostgreSQL, Supabase Auth.
- **Architecture:** as defined in `DATABASE_SCHEMA.md`, `INVENTORY_SYNC.md`, `SECURITY.md`, `API_SPECIFICATION.md`. This roadmap does not redefine modules; it schedules them.
- **P0 must be 17/17 at CP4 before any P1 work begins** (PRD §20).
- **Cut list (P1 only):** (1) `reply_text` clarification; (2) confidence badges; (3) voice counter sale; (4) reconciliation UI (keep API); (5) adjust UI. **P0 is never cut.** If P0 slips, drop UI polish, not stock-atomicity tests (PRD §20).

---

## 2. Module Map (reference only)

| Module | Folder | Owner |
|---|---|---|
| A. Contracts | `/lib/schemas` | Shared, frozen at CP1 |
| B. Database | `/supabase/migrations`, `/supabase/seed.sql` | Dev A |
| C. AI client | `/lib/ai` | Dev A |
| D. Matcher | `/lib/matching` | Dev A |
| E. Inventory service | `/lib/inventory` | Dev A |
| F. API routes | `/app/api/**` | Dev A (logic), Dev B (glue) |
| G. UI | `/app/(app)/**`, `/components` | Dev B |

Rules (PRD §9.6): modules talk only through `/lib/schemas` types; only E calls stock-changing SQL; only C calls Adaption; the UI never writes Supabase tables directly. Schemas frozen at CP1.

---

## 3. Milestones

Each milestone has an owner, a checkpoint, and a test gate. A milestone is "done" only when its tests pass in CI and the checkpoint criteria are met.

### M0 — Repo and POC (Hours 0–3) — Checkpoint CP1

**Dev A**
- Adaption POC T1, T2, T3, T4, T7 (PRD §9.2). Record results in README. Choose `ADAPTION_MODEL` provisionally.
- Draft `/lib/schemas` (extraction, API request/response, enums). Coordinate with Dev B on the `clarifications[]` shape.

**Dev B**
- Repo, Next.js 16 + Tailwind + TypeScript scaffold.
- Supabase project, Vercel project deployed (hello world), env vars set (`ADAPTION_API_KEY`, `ADAPTION_MODEL`, Supabase URL + anon key).
- README skeleton (problem, setup, env, architecture diagram placeholder).

**CP1 gate (blocking):**
- Schemas frozen; both developers agree.
- Deploy URL live; a trivial route returns 200.
- Model chosen provisionally; T1–T4 pass.
- `clarifications[]` shape resolved `[UNRESOLVED at start]`.

### M1 — Schema, Auth, Skeleton UI (Hours 3–10)

**Dev A**
- Migrations from `DATABASE_SCHEMA.md`: tables, composite FKs, RLS policies, `is_shop_member`, `SECURITY DEFINER` functions (`fn_confirm_order`, `fn_cancel_order`, `fn_complete_order`, `fn_reject_order`, `fn_create_counter_sale`), revoked direct writes, immutable-ledger trigger, `inventory_integrity` view.
- `supabase/seed.sql` with ~30 products (loose and packaged) and `initial_stock` ledger rows so `inventory_integrity` starts empty.
- DB tests for confirm/cancel/complete/counter sale, rollback, idempotent replay, `inventory_integrity` empty after each.

**Dev B**
- Supabase Auth (email login), session handling, `requireShopContext` glue.
- Layout, Orders list, Inventory, Catalogue pages against typed mocks.
- Typed mocks generated from `/lib/schemas`.

### M2 — Parse Pipeline End-to-End (Hours 10–18) — Checkpoint CP2

**Dev A**
- `/lib/ai`: Adaption client, prompt contract (PRD §9.5), redaction, retry, `ai_extractions` logging.
- `/lib/matching`: normalisation, unit table, pack rules, ambiguity engine, conditional rules.
- `POST /api/orders/parse` (route 1) with Zod validation and error mapping.
- Run T5 (30-message eval) and T6 (latency).

**Dev B**
- New Order page (paste + parse), Order Detail with clarification UI (DB-built options, no AI-generated options).
- Wire the parse response into Order Detail using typed mocks until the real endpoint is stable.

**CP2 gate (blocking):**
- Parse works end to end on the deployed app for the eval-set messages.
- T5 pass gate met (≥ 85% correct line items, 0 invented fields) **or** documented fallback to best-scoring model with manual-fix path widened.
- T6 median < 8 s (or documented exception).

### M3 — Full J1 and J2 on Deployed URL (Hours 18–26) — Checkpoint CP3

**Dev A**
- Routes 3–14 with error mapping per `API_SPECIFICATION.md` and `ERROR_HANDLING.md`.
- Inventory service wrappers (`/lib/inventory`) that call only the SQL functions.
- DB function tests for every route; concurrency test (AC-11) passing.
- RLS and cross-shop isolation tests (AC-12).

**Dev B**
- Wire real APIs into Orders list, Order Detail (Confirm / Reject / Cancel / Complete), Counter Sale page, low-stock acknowledgement, Inventory and Catalogue pages.
- Error state mapping per `ERROR_HANDLING.md` §5.
- Mobile-first pass at 375 px.

**CP3 gate (blocking):**
- Full J1 (paste → clarify → confirm → complete/cancel) works on the deployed URL.
- J2 (manual counter sale) works and deducts stock.
- Concurrency test passes.
- All P0 routes exist with the correct error codes.

### M4 — P0 Acceptance Run (Hours 26–30) — Checkpoint CP4

**Both**
- P0 bug fixes, prompt tuning, UI polish, error-state polish.
- Run the full P0 acceptance suite: 17/17 must pass.
- `inventory_integrity` empty after the suite.
- AI eval rerun (T5, T6) with final prompt and model.

**CP4 gate (blocking): P0 must be 17/17 before any P1 work starts.**
If P0 is not 17/17, drop UI polish, not stock-atomicity tests (PRD §20). Do not start P1.

### M5 — P1 in Priority Order (Hours 30–38)

Each P1 item time-boxed. If a box is missed, cut it per the cut list.

**Dev A**
1. `POST /api/inventory/adjust` (route 16) + DB function + tests.
2. `POST /api/reconciliations` and `POST /api/reconciliations/:id/commit` (routes 17–18) + conflict logic + tests (AC-20).
3. `POST /api/inventory/:variantId/verify` (route 19).
4. `POST /api/orders/:id/clarify` alt body `reply_text` (route 7) + AI-picks-option-ID guardrail test (AC-22).

**Dev B**
1. Adjust stock UI.
2. Reconciliation UI (preview, conflict list, order actions).
3. Voice counter sale (`POST /api/counter-sales/parse`) + `hi-IN`/`en-IN` device test.
4. Confidence badges (7-day rule `[ASSUMPTION]`).

**Order of cuts if behind:** reply_text → confidence badges → voice → reconciliation UI (keep API) → adjust UI (PRD §20).

**Feature freeze at Hour 38.**

### M6 — Regression and Delivery (Hours 38–44) — Checkpoint CP5

**Dev A**
- Full regression: DB, API, concurrency, security, AI eval.
- README completion: setup, env vars, architecture diagram, seed instructions, AI approach and limits, test instructions, known limitations.
- Known-limitations must include: unrecorded counter sales cause drift (PRD §12.4); no offline queue (PRD §8.8); stock is "recorded" not physical (PRD §15).

**Dev B**
- Production deploy check; seed demo data; smoke test on public URL.
- Record demo video ≤ 3 min (paste Hinglish → clarification → confirm → counter-sale conflict → complete/cancel).
- Submission checklist per PRD §22.

**CP5 gate (blocking):**
- Deployed URL stable; smoke test passes.
- README complete; a new developer can run the app from it.
- Demo video uploaded; submission uploaded.
- P0 acceptance still 17/17 after the regression run.

### M7 — Pitch and Final Checks (Hours 44–48)

**Both**
- Pitch slides (5 min): problem, demo, architecture, safe-AI principle, roadmap.
- Q&A prep (3 min): accuracy, privacy, unrecorded counter sales, why reserve-at-confirm, why Adaption, how overselling is prevented.
- Final smoke test on the public URL; confirm live deployment; re-record video if needed.

---

## 4. Dependency Graph

```
CP1 (schemas frozen, deploy live, model chosen)
  └─> M1 (DB functions, auth, skeleton UI)
        └─> M2 (parse pipeline end to end) — CP2
              └─> M3 (full J1 + J2) — CP3
                    └─> M4 (P0 17/17) — CP4
                          └─> M5 (P1 in priority order) — Feature freeze h38
                                └─> M6 (regression, delivery) — CP5
                                      └─> M7 (pitch, final checks)
```

Dev A and Dev B work in parallel within each milestone. Checkpoints are the only synchronisation barriers. If Dev A finishes M1 early, they start M2's AI client; if Dev B finishes M1 early, they extend the mock layer, not the real API wiring (API is not stable until M2).

---

## 5. Risk Register (roadmap-relevant)

| # | Risk | Mitigation | Owner |
|---|---|---|---|
| R1 | Adaption accuracy or latency below gate (T5, T6) | Fall back to best-scoring model; widen manual-fix path; document in README | Dev A |
| R2 | `json_schema` strict not enforced (T4) | Fall back to `json_object` + Zod + prompt + retry | Dev A |
| R3 | `pg_trgm` unavailable | `ILIKE` fallback; unit test toggles the flag | Dev A |
| R4 | Rate limits during demo (T7) | Retry/backoff; document limit in README; queue-free | Dev A |
| R5 | P0 slips past Hour 30 | Drop UI polish, not stock-atomicity tests; never cut P0 (PRD §20) | Both |
| R6 | Two operators edit the same order during demo | `version` check + `VERSION_CONFLICT`; demonstrate the conflict path | Dev B |
| R7 | Free-tier deployment expires before judging | Confirm period and plan limits; keep Supabase project active (PRD §21 item 13) | Dev B |
| R8 | Web Speech API unsupported (P1) | Manual counter sale remains; P1 is cuttable | Dev B |
| R9 | Secrets leak in bundle | `server-only`, grep build output, `.env.example` only (PRD §10.6, AC-12) | Dev B |
| R10 | Unrecorded counter sales cause drift | Counter-sale UX + reconciliation (P1) + honest labelling (PRD §12.4, §15) | Both |

---

## 6. Assumptions and Open Questions
- `[ASSUMPTION]` Two developers can run the milestones in parallel as listed; PRD §24 calls this "plausible but tight".
- `[UNRESOLVED]` `clarifications[]` shape frozen at CP1; if not frozen in time, the UI uses a temporary ad hoc shape and both developers refactor at CP3 — flagged as a risk.
- `[UNRESOLVED]` `EXTRACTION_FAILED` 502 vs 200 (see `ERROR_HANDLING.md` §7); resolve at CP1 so route 1 is stable for M2.
- `[UNRESOLVED]` `version` required on route 4; resolve at CP1 so the UI contract is stable for M2/M3.
- `[UNRESOLVED]` Whether the AI eval dataset is frozen at CP1; recommendation is yes, so CP2 and CP4 results are comparable.
- `[UNRESOLVED]` Required maintenance period for the live deployment (PRD §21 item 15); read hackathon rules in M0 and set a reminder in M6.

---

## 7. Definition of Done (per milestone)

A milestone is done when:
1. Its routes exist and return the codes in `API_SPECIFICATION.md`.
2. Its tests pass in CI (`TESTING_STRATEGY.md` §11 execution order).
3. `inventory_integrity` is empty after its test run.
4. Its checkpoint gate criteria are met and recorded in the README's status section.
5. No P0 test regressed (for P1 milestones).