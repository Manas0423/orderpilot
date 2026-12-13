# ERROR_HANDLING.md

**Project:** OrderPilot
**Version:** 1.0 (derived from PRD v0.3)
**Date:** 12 Dec 2026
**References:** `API_SPECIFICATION.md`, `DATABASE_SCHEMA.md`, `INVENTORY_SYNC.md`, `SECURITY.md`, PRD v0.3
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
5. **Retries are idempotent.** Same-key/same-payload counter sales and adjustments return the original result (`meta.duplicate_request = true`), including a zero-delta adjustment batch; same key with a different canonical payload returns `DUPLICATE_REQUEST` (409). Lifecycle operations use state-guarded replay and do not provide full mismatch detection. Persist the fingerprint and replay result independently of ledger rows so no-op batches replay.

---

## 2. Error Taxonomy

Four categories, each with a canonical HTTP mapping (mirrors `API_SPECIFICATION.md` §1.2).

| Category | Codes | HTTP | Source |
|---|---|---|---|
| Client/transport | `UNAUTHORIZED`, `NO_SHOP`, `VALIDATION_ERROR`, `NOT_FOUND` | 401 / 403 / 400 / 404 | Route handler (auth, membership, Zod, lookup) |
| State | `INVALID_STATE`, `UNRESOLVED_ITEMS`, `VERSION_CONFLICT`, `LOW_STOCK_NOT_ACKNOWLEDGED` | 409 | Route handler + lifecycle rules (PRD §8.6) |
| Stock | `INSUFFICIENT_STOCK`, `RESERVED_CONFLICT`, `RECONCILIATION_CONFLICT` | 409 | DB function (PRD §12.2, §12.6) |
| AI | `EXTRACTION_FAILED` | 502 | Adaption client after at most one retry within the 15-second total budget (PRD §8.1) |
| Transient database contention | `BUSY` | 503 | PostgreSQL lock timeout SQLSTATE `55P03`; retryable, no partial write; proposed lock timeout 3 s. |
| Public abuse limit (proposed) | `RATE_LIMITED` | 429 | Shared public limiter; response includes retry-after seconds; no order created. Threshold/provider remain OPEN. |
| Integrity/fallback | `INTEGRITY_ERROR`, `INTERNAL_ERROR` | 500 | Constraint/unique violation or unhandled error; safe generic response and request ID |
| Idempotent replay | `meta.duplicate_request = true` | 200 | DB function / key+payload comparison or lifecycle state guard |
| Idempotency mismatch | `DUPLICATE_REQUEST` | 409 | same key, different payload on counter sale or adjustment |

Envelope (unchanged from `API_SPECIFICATION.md`):

```
{ ok: false, error: { code, message, details: {} } }
```

---

## 3. Layer-by-Layer Handling

### 3.1 Authentication and Shop Context
- Every owner route calls `supabase.auth.getUser()` server-side. Only the D44 public catalogue read is unauthenticated, through a scoped allow-listed function. Public order submission, customer history and cancellation require a verified customer session and ownership checks; anonymous order submissions are rejected. Neither customer nor owner clients can set trusted shop/price/delivery fee/status/stock fields. Missing/expired owner or customer session → `UNAUTHORIZED` (401). Invalid OTP maps to the auth provider error contract; provider-specific codes remain unselected.
- Session with no `shop_members` row → `NO_SHOP` (403), distinct from `UNAUTHORIZED`. D19 guarantees one owner per shop; whether one owner can own multiple shops is not approved.
- Service-role key not used in user-facing routes in the primary design. If used as fallback, `requireShopContext(req)` resolves `shop_id` first and every query filters by it (PRD §10.6). Failed context resolution → `UNAUTHORIZED`, never a default shop.

### 3.2 Request Validation (Zod)
- All bodies/query params validated by Zod schemas in `/lib/schemas`. Failure → `VALIDATION_ERROR` (400) with `details: { fields: { field: [messages] } }`.
- Length limits enforced before the AI call: message 1–1000 chars (PRD §8.1). `customer_label` limit is `[ASSUMPTION]` ≤ 80 chars.
- Enum membership enforced for `status`, `requested_unit`, `condition`, `resolution`, `clarification_reason`, `mode`, `txn_type` — as defined in PRD §10.2 and mirrored in `DATABASE_SCHEMA.md`.
- Validation never consults the DB; DB constraints remain the last line of defence.

### 3.3 AI Extraction (`POST /api/orders/parse`)
Consistent with `API_SPECIFICATION.md` route 1 and PRD §8.1, §9.3, §13:
- **Invalid JSON or schema mismatch:** retry once within a 15-second total budget that includes the retry, then `EXTRACTION_FAILED` (502). Order created as `draft` with empty items; UI opens manual builder. Logged in `ai_extractions` with `status ∈ {invalid_json, schema_error}`.
- **Total timeout (15 s for the entire AI step, including retry):** `EXTRACTION_FAILED`, logged as `timeout`.
- **API error / rate limit:** `EXTRACTION_FAILED`, logged as `api_error`. At most one retry is allowed, and the initial call plus retry/backoff must remain inside the 15-second total budget (AD-3).
- **Prompt injection:** no effect on price/variant/stock because the extraction schema has no such fields (PRD §9.4, AC-15). Parsed as ordinary content.
- **Logging:** `ai_extractions` stores `model`, `status`, `latency_ms`, `input_hash` (never raw text), validated `output`, `error` (PRD §7, §10.2, §14).

The route returns `EXTRACTION_FAILED` with HTTP 502 and a draft order in `error.details.order` when extraction fails, so the operator can proceed in the manual builder.

### 3.4 Matching and Unit Resolution (not HTTP errors)
Per PRD §8.2–§8.4, matching problems are **per-item `resolution` values**, not request failures. The order is created successfully and the operator resolves lines via `/api/orders/:id/clarify` (route 6) or `/api/orders/:id/items/:itemId` (route 5).
- `ambiguous` with `clarification_reason ∈ {variant, pack_multiple, unit_mismatch, relative_size, missing_quantity}`.
- `not_found`.
- `skipped_unavailable` (conditional items only; does not block the order).

The UI renders these as inline states, not toasts. Only when the operator presses **Confirm** does the unresolved state become a blocking error (`UNRESOLVED_ITEMS`).

### 3.5 Lifecycle Errors
- Any transition not in PRD §8.6 → `INVALID_STATE` (409) with `{ current_status, allowed_transitions }`.
- Owner edits to a `confirmed` order follow approved D21: existing prices persist, quantity-only edits do not reprice, catalogue changes do not reprice existing orders, new items use current catalogue price, owner overrides are allowed, and every edit/override writes immutable audit history. Version checks and atomic stock/reservation revalidation remain mandatory. Editing after `completed`, `cancelled`, or `rejected` returns `INVALID_STATE`.
- D21 price and audit behavior is approved and specified in `API_SPECIFICATION.md` §4.1. Invalid or negative `unit_price_paise_override` values return `VALIDATION_ERROR`. Do not infer pricing when replacing an existing item with a different variant. A stale version or stock conflict must not persist an audit event.
- `VERSION_CONFLICT` (409) when the expected `orders.version` is stale on item-edit routes 4–6 or confirm route 8. Confirm replay is checked before version validation; otherwise the client refetches and reapplies.

### 3.6 Stock Errors (inside DB functions)
Consistent with `INVENTORY_SYNC.md` and PRD §12.2, §12.3, §12.6:
- **Confirm:** any required line `available < qty` → whole transaction rolls back, `INSUFFICIENT_STOCK` with per-line `{ item_id, variant_id, requested, available }`. Conditional lines that no longer satisfy availability → `skipped_unavailable` (do not abort; PRD §8.4 rule 6).
- **Complete:** inconsistent state → `INSUFFICIENT_STOCK`, rollback.
- **Counter sale:** `available < qty` → `INSUFFICIENT_STOCK`.
- **Adjust (required MVP, sequenced after P0):** counted result `< reserved` → `RESERVED_CONFLICT` with `{ variants, affected_orders }`; a negative counted quantity → `VALIDATION_ERROR`. Both failures roll back the entire single/bulk adjustment operation.
- **Catalogue import (P0):** invalid file/row or commit failure returns `VALIDATION_ERROR` with row-indexed issues, and no catalogue/inventory writes persist. Duplicate rows are highlighted; exact duplicate resolution policy remains open. Import commit always rolls back all rows on any failure.
- **Public order submission (P0):** require verified customer session/name/mobile; invalid shop/variant, malformed cart, invalid fulfillment/address/pin, or unavailable quantity fails without creating a partial order and never reserves stock. Owner confirmation rechecks stock. Customer may cancel only own `pending_approval` order; later self-cancel returns `INVALID_STATE`. A delivery charge is server-derived and cannot be overwritten by the client.
- **Reconciliation commit (P1):** any line `counted < reserved` → `RECONCILIATION_CONFLICT` with `details: { variants, affected_orders }`; nothing committed (PRD §12.6).
- Both `RESERVED_CONFLICT` and `RECONCILIATION_CONFLICT` use `{ variants: [{ variant_id, reserved, counted? }], affected_orders: [{ order_id, customer_label, reserved_qty, status: "confirmed" }] }`.
- **Check constraints** (`on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand`, `resolution` consistency) are the final defence (PRD §10.4 item 5). Constraint violation maps to `INTERNAL_ERROR` and logs — never a user-facing stock error.
- **Immutable ledger:** trigger raises on `UPDATE`/`DELETE`; maps to `INTERNAL_ERROR` and logs.

### 3.7 Idempotency and Replay
- `confirm`, `cancel`, `complete` are state-guarded. Replay after success is checked before order-version validation and returns `meta.duplicate_request: true`; these actions do not claim full key/payload mismatch detection.
- Counter sales and adjustments use `mutation_idempotency` as defined in `DATABASE_SCHEMA.md` §3.13; the ledger is not the replay store. Fingerprint scope is `(shop_id, operation, key)`; body and mutation commit together. Zero-change adjustment stores replay state without a ledger row. Records have no automatic expiry under the proposed default.
- Same key + different payload on either route returns `DUPLICATE_REQUEST` (409).
- Ledger unique key `(shop_id, variant_id, txn_type, ref_id)` is the final guard (PRD §10.2, §11). Duplicate detected inside the function returns the original result.
- Missing `idempotency_key` on a stock-changing route → `VALIDATION_ERROR`.

### 3.8 Concurrency
- Postgres row locks (`SELECT ... FOR UPDATE` ordered by `variant_id`) serialise competing stock operations. Loser sees `available = 0` → `INSUFFICIENT_STOCK` (PRD §12.3, AC-11).
- Duplicate lines for the same variant aggregated before locking to avoid deadlocks (PRD §10.2 note).
- Item-edit routes use `If-Match` with `orders.version`; confirm sends the expected version in its body (API-D6, separate from product D6 alias approval). A stale version returns `VERSION_CONFLICT`. Confirm checks successful state-guarded replay before version validation. Confirmed-order edits also revalidate stock and update reservations atomically. UI refetches and asks the owner to reapply after a conflict.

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
    details: { shortages: [ { item_id, variant_id, requested, available } ] } } }

// Invalid lifecycle transition
{ ok: false, error: { code: "INVALID_STATE",
    message: "Order is completed",
    details: { current_status: "completed", allowed_transitions: [] } } }

// Reconciliation conflict (P1)
{ ok: false, error: { code: "RECONCILIATION_CONFLICT",
    message: "Counted quantity is below reserved quantity",
    details: { variants: [ { variant_id, counted, reserved } ],
               affected_orders: [ { order_id, customer_label, reserved_qty, status: "confirmed" } ] } } }

// AI failure
{ ok: false, error: { code: "EXTRACTION_FAILED",
    message: "Could not read the message. Please enter items manually.",
    details: { order: { id: order_id, status: "draft" }, manual_mode: true } } }

// Idempotent replay (success envelope, meta flag)
{ ok: true, meta: { duplicate_request: true }, data: { order, reserved, skipped, low_stock_warnings } }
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
| `meta.duplicate_request` | Silent (original result displayed) |
| `DUPLICATE_REQUEST` | Explain that the request key was already used with different sale/adjustment details; start a new action with a new key |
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
- `[VERIFY]` Retry/backoff scheduling must fit the approved 15-second total AI budget, with at most one retry.
- `EXTRACTION_FAILED` uses HTTP 502; the response details include the created draft order when available.
- Route 4 (`POST /items`) requires the client order version, matching routes 5 and 6.
- A4 response shape is documented in `API_SPECIFICATION.md` §4.6; verify Zod/schema parity when types are authored.
- `[PROPOSED TECHNICAL DEFAULT]` Idempotency record schema and retention in `DATABASE_SCHEMA.md` §3.13; reversal self-link; 3-second lock timeout; see API specification contracts. None is runtime verified.
- `[OPEN — USER APPROVAL REQUIRED]` D21 price for replacing an existing item with another variant is unspecified; do not infer. Other remaining items: predefined D40 reason list, reversal batch/one-time semantics, A2 count scope, and D44 slug lifecycle, duplicate-submit UX, privacy/data handling and abuse limits/provider. Intermediate customer labels are approved; their mapping to existing backend states remains a technical decision. Reviews/ratings and popularity sorting are excluded from MVP; account contains the five approved sections only. The no-exact-stock/count-ceiling interaction needs technical resolution.
- `[OPEN CONTRACT]` Import template columns/duplicate policy/XLSX parser; public rate-limit thresholds; customer privacy notice and non-order-history data handling/retention.
- D23's latest approval excludes partial payments, balances and customer credit. Payment failures must never create a partially paid state in MVP.
- PRD §11 lists `UNRESOLVED_ITEMS` twice; it is one code.


## 8. Customer storefront error/state handling (D44)
- Empty cart offers Continue Shopping; no search results offers Clear Filters; loading catalogue uses skeleton cards.
- Network failures offer Retry; order submission failures show an understandable message and Retry without representing an order as placed.
- Out-of-stock variants remain visible with an Out of Stock label and disabled Add.
- Successful submission displays order number, Pending and View My Order.
- Checkout revalidates authoritative prices, configured fee and available stock. Do not accept client-supplied prices/stock; a stock conflict creates no order or reservation.
- Exact status mapping for the approved intermediate customer-facing labels must use the existing state machine and remains an OPEN technical design decision.
