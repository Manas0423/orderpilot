# ERROR_HANDLING.md

**Project:** OrderPilot
**Version:** 1.0 (derived from PRD v0.2)
**Date:** 12 Dec 2026
**References:** `API_SPECIFICATION.md`, `DATABASE_SCHEMA.md`, `INVENTORY_SYNC.md`, `SECURITY.md`, PRD v0.2
**Scope:** Documentation only. No application code.

## Table of Contents
1. Scope and Principles
2. Error Taxonomy
3. Layer-by-Layer Handling
4. Error Response Shapes
5. User-Facing Mapping (UI contract)
6. Logging and Observability
7. Assumptions and Open Questions

---

## 1. Scope and Principles

This document defines how OrderPilot surfaces, logs, and recovers from failures across the Next.js 16 App Router route handlers, the Supabase PostgreSQL functions, and the Adaption AI client. It is consistent with `API_SPECIFICATION.md` (error envelope and codes), `DATABASE_SCHEMA.md` (single-writer functions, constraints, immutable ledger), and `INVENTORY_SYNC.md` (transaction boundaries, reservation semantics). It does not restate those documents; it references them.

Five governing principles (PRD §7, §9.4, §10.4, §11, §12.2):

1. **One transaction per stock change.** Every stock mutation is one `SECURITY DEFINER` SQL function. Any failure rolls back inventory and ledger together. No partial reservation, no orphan ledger row.
2. **AI is never on the stock path.** Extraction failure degrades to the manual builder; stock features are unaffected.
3. **Fail closed on stock.** If availability cannot be proven inside the locked transaction, the operation aborts with `INSUFFICIENT_STOCK` rather than risk overselling.
4. **Errors are typed and mapped.** The UI maps `error.code` to plain-language messages (PRD §15); the API never leaks SQL errors or stack traces.
5. **Retries are idempotent.** A repeated stock-changing request returns the original result (`DUPLICATE_REQUEST` in `meta`) and never writes a second ledger row.

---

## 2. Error Taxonomy

Four categories, each with a canonical HTTP mapping (mirrors `API_SPECIFICATION.md` §1.2).

| Category | Codes | HTTP | Source |
|---|---|---|---|
| Client/transport | `UNAUTHORIZED`, `VALIDATION_ERROR`, `NOT_FOUND` | 401 / 400 / 404 | Route handler (auth, Zod, lookup) |
| State | `INVALID_STATE`, `UNRESOLVED_ITEMS`, `VERSION_CONFLICT`, `LOW_STOCK_NOT_ACKNOWLEDGED` | 409 | Route handler + lifecycle rules (PRD §8.6) |
| Stock | `INSUFFICIENT_STOCK`, `RESERVED_CONFLICT`, `RECONCILIATION_CONFLICT` | 409 | DB function (PRD §12.2, §12.6) |
| AI | `EXTRACTION_FAILED` | 502 | Adaption client after one retry (PRD §8.1) |
| Idempotent | `DUPLICATE_REQUEST` | 200 (meta flag) | DB function / ledger unique key |
| Fallback | `INTERNAL_ERROR` | 500 | Unhandled exception |

Envelope (unchanged from `API_SPECIFICATION.md`):

```
{ ok: false, error: { code, message, details? } }
```

---

## 3. Layer-by-Layer Handling

### 3.1 Authentication and Shop Context
- Every route calls `supabase.auth.getUser()` server-side. Missing/expired JWT → `UNAUTHORIZED` (401). Client-sent user ID or `shop_id` is never trusted (PRD §10.6, `SECURITY.md`).
- Session with no `shop_members` row → `UNAUTHORIZED`. MVP has one membership per user (FR-14).
- Service-role key not used in user-facing routes in the primary design. If used as fallback, `requireShopContext(req)` resolves `shop_id` first and every query filters by it (PRD §10.6). Failed context resolution → `UNAUTHORIZED`, never a default shop.

### 3.2 Request Validation (Zod)
- All bodies/query params validated by Zod schemas in `/lib/schemas`. Failure → `VALIDATION_ERROR` (400) with `details: { field: [messages] }`.
- Length limits enforced before the AI call: message 1–1000 chars (PRD §8.1). `customer_label` limit is `[ASSUMPTION]` ≤ 80 chars.
- Enum membership enforced for `status`, `requested_unit`, `condition`, `resolution`, `clarification_reason`, `mode`, `txn_type` — as defined in PRD §10.2 and mirrored in `DATABASE_SCHEMA.md`.
- Validation never consults the DB; DB constraints remain the last line of defence.

### 3.3 AI Extraction (`POST /api/orders/parse`)
Consistent with `API_SPECIFICATION.md` route 1 and PRD §8.1, §9.3, §13:
- **Invalid JSON or schema mismatch:** retry once, then `EXTRACTION_FAILED` (502). Order created as `draft` with empty items; UI opens manual builder. Logged in `ai_extractions` with `status ∈ {invalid_json, schema_error}`.
- **Timeout (15 s):** `EXTRACTION_FAILED`, logged as `timeout`.
- **API error / rate limit:** `EXTRACTION_FAILED`, logged as `api_error`. Internal retry/backoff permitted (POC T7) but request must not hang. Suggested policy `[ASSUMPTION]`: 3 attempts, exponential backoff 250/500/1000 ms, then fail.
- **Prompt injection:** no effect on price/variant/stock because the extraction schema has no such fields (PRD §9.4, AC-15). Parsed as ordinary content.
- **Logging:** `ai_extractions` stores `model`, `status`, `latency_ms`, `input_hash` (never raw text), validated `output`, `error` (PRD §7, §10.2, §14).

The order creation itself is not an error path: the route returns a `draft` order so the operator can proceed. `[UNRESOLVED]` Whether `EXTRACTION_FAILED` should be 502 or 200 with `manual_mode: true`. Flag for CP1; documented behaviour keeps the code and the order creation.

### 3.4 Matching and Unit Resolution (not HTTP errors)
Per PRD §8.2–§8.4, matching problems are **per-item `resolution` values**, not request failures. The order is created successfully and the operator resolves lines via `/api/orders/:id/clarify` (route 6) or `/api/orders/:id/items/:itemId` (route 5).
- `ambiguous` with `clarification_reason ∈ {variant, pack_multiple, unit_mismatch, relative_size, missing_quantity}`.
- `not_found`.
- `skipped_unavailable` (conditional items only; does not block the order).

The UI renders these as inline states, not toasts. Only when the operator presses **Confirm** does the unresolved state become a blocking error (`UNRESOLVED_ITEMS`).

### 3.5 Lifecycle Errors
- Any transition not in PRD §8.6 → `INVALID_STATE` (409) with `{ current_status, allowed_transitions }`.
- Editing after `confirmed` → `INVALID_STATE`; operator cancels and creates a new order (PRD §8.6).
- `VERSION_CONFLICT` (409) when `orders.version` is stale on routes 4–6. Client refetches and reapplies.

### 3.6 Stock Errors (inside DB functions)
Consistent with `INVENTORY_SYNC.md` and PRD §12.2, §12.3, §12.6:
- **Confirm:** any required line `available < qty` → whole transaction rolls back, `INSUFFICIENT_STOCK` with per-line `{ item_id, variant_id, requested, available }`. Conditional lines that no longer satisfy availability → `skipped_unavailable` (do not abort; PRD §8.4 rule 6).
- **Complete:** inconsistent state → `INSUFFICIENT_STOCK`, rollback.
- **Counter sale:** `available < qty` → `INSUFFICIENT_STOCK`.
- **Adjust (P1):** result `< reserved` or `< 0` → `RESERVED_CONFLICT`.
- **Reconciliation commit (P1):** any line `counted < reserved` → `RECONCILIATION_CONFLICT` with `details: { variants, affected_orders }`; nothing committed (PRD §12.6).
- **Check constraints** (`on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand`, `resolution` consistency) are the final defence (PRD §10.4 item 5). Constraint violation maps to `INTERNAL_ERROR` and logs — never a user-facing stock error.
- **Immutable ledger:** trigger raises on `UPDATE`/`DELETE`; maps to `INTERNAL_ERROR` and logs.

### 3.7 Idempotency and Replay
- `confirm`, `cancel`, `complete` are state-guarded. Repeat after success → stored result with `meta.duplicate: true`.
- `counter-sales` uses `orders(shop_id, idempotency_key)` unique index.
- `adjust` uses the idempotency key as ledger `ref_id`.
- Ledger unique key `(shop_id, variant_id, txn_type, ref_id)` is the final guard (PRD §10.2, §11). Duplicate detected inside the function returns the original result.
- Missing `idempotency_key` on a stock-changing route → `VALIDATION_ERROR`.

### 3.8 Concurrency
- Postgres row locks (`SELECT ... FOR UPDATE` ordered by `variant_id`) serialise competing stock operations. Loser sees `available = 0` → `INSUFFICIENT_STOCK` (PRD §12.3, AC-11).
- Duplicate lines for the same variant aggregated before locking to avoid deadlocks (PRD §10.2 note).
- Editing routes use `orders.version`; stale → `VERSION_CONFLICT`. UI refetches, shows new state, operator reapplies.

### 3.9 Network and Connectivity
- No offline queue (PRD §8.8). A request that fails mid-flight writes nothing; transaction guarantees no partial state. UI shows "no connection" banner; operator retries manually.
- Retried stock-changing requests with the same `idempotency_key` are safe.

### 3.10 Unexpected Errors
- Unhandled exception → `INTERNAL_ERROR` (500) with generic message. Stack traces logged server-side only, never returned.
- Route handler logs a correlation ID so the operator's report can be traced.
- If an unexpected error occurs inside a stock function, the transaction rolls back and `inventory_integrity` must still return zero rows (tested in `TESTING_STRATEGY.md` §2.5.4).

---

## 4. Error Response Shapes

```
// Stock shortage at confirm
{ ok: false, error: { code: "INSUFFICIENT_STOCK",
    message: "Not enough stock for 2 line(s)",
    details: { lines: [ { item_id, variant_id, requested, available } ] } } }

// Invalid lifecycle transition
{ ok: false, error: { code: "INVALID_STATE",
    message: "Order is completed",
    details: { current_status: "completed", allowed_transitions: [] } } }

// Reconciliation conflict (P1)
{ ok: false, error: { code: "RECONCILIATION_CONFLICT",
    message: "Counted quantity is below reserved quantity",
    details: { variants: [ { variant_id, counted, reserved } ],
               affected_orders: [ { order_id, customer_label, quantity } ] } } }

// AI failure
{ ok: false, error: { code: "EXTRACTION_FAILED",
    message: "Could not read the message. Please enter items manually.",
    details: { order_id, manual_mode: true } } }

// Idempotent replay (success envelope, meta flag)
{ ok: true, meta: { duplicate: true }, data: { order, reserved, skipped, low_stock_warnings } }
```

---

## 5. User-Facing Mapping (UI contract)

Mirrors PRD §15 and `API_SPECIFICATION.md` §1.2.

| Code | UI behaviour |
|---|---|
| `INSUFFICIENT_STOCK` | Per-line available quantity shown; operator may edit qty, remove the line, or reject |
| `INVALID_STATE` | Action disabled/hidden; show allowed transitions |
| `VERSION_CONFLICT` | "Order changed by someone else. Reloading…" then refetch |
| `UNRESOLVED_ITEMS` | Scroll to first unresolved line; clarify options shown |
| `LOW_STOCK_NOT_ACKNOWLEDGED` | Amber "I have checked the shelf" tick required before Confirm |
| `EXTRACTION_FAILED` | Manual builder opens with the original message pre-filled |
| `RECONCILIATION_CONFLICT` | List affected orders with Cancel / Edit / Reject (PRD §12.6) |
| `DUPLICATE_REQUEST` | Silent (original result displayed) |
| `INTERNAL_ERROR` | Generic retry message; correlation ID shown to support |

---

## 6. Logging and Observability
- `ai_extractions` is the AI audit log (PRD §7, §10.2).
- `inventory_ledger` is the stock audit log: every row stores `actor_id`, `reason` (where applicable), `on_hand_after`, `reserved_after` (PRD §10.2, §10.3).
- Application logs must not contain raw message text, phone numbers, or other personal data (PRD §14).
- Every stock-changing route logs a correlation ID and the resulting ledger `ref_id` so failures can be traced to rows.

---

## 7. Assumptions and Open Questions

- `[ASSUMPTION]` `customer_label` max length 80 chars; PRD silent.
- `[ASSUMPTION]` AI retry backoff 250/500/1000 ms, 3 attempts; PRD mentions "retry/backoff" without numbers (POC T7).
- `[UNRESOLVED]` `EXTRACTION_FAILED` as HTTP 502 vs 200 with `manual_mode: true` — confirm at CP1. Response shape and order creation are unaffected.
- `[UNRESOLVED]` Whether route 4 (`POST /items`) requires `version` in addition to routes 5 and 6. Documented as required for consistency; flag at CP1.
- `[UNRESOLVED]` `clarifications[]` shape in the parse response is not typed in the PRD; schema must be frozen at CP1.
- `[UNRESOLVED]` PRD §11 lists `UNRESOLVED_ITEMS` twice; treated as one code.