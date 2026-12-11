# OrderPilot - API_SPECIFICATION.md

**Status:** design. Baseline: PRD v0.2 Section 11 (route numbers kept so you can trace them). `[PROPOSED]` = change needing approval (DATABASE_SCHEMA.md Section 9). Code snippets are illustrative; no application code is modified.

---

## 1. How Next.js talks to Supabase

```
Browser (React UI) --HTTP/JSON--> Next.js Route Handlers (/app/api/**) --user-session client--> Supabase Postgres (RLS + functions)
        |                                      |
        |-- sign in/out only --> Supabase Auth  |-- server-only --> Adaption AI (parse routes only)
```

| Concern | Decision |
|---|---|
| UI data access | UI calls only our `/api/*` routes (PRD module G). The browser Supabase client is used for login/logout only |
| Server client | In each route handler create a server client from the request cookies (`@supabase/ssr`). It carries the user's JWT, so **RLS and function checks run as that user** |
| Auth check | First line of every handler: `getUser()`. No user -> 401 `UNAUTHORIZED` |
| Reads | `select` on `v_variant_stock`, `orders`, `order_items` through the user client (RLS filters the shop) |
| Writes | **Only `supabase.rpc('fn_...')`**, one RPC per user action. Never several writes from TypeScript for one business action: they would be separate transactions |
| Stock wrappers | `/lib/inventory` is the only module calling stock RPCs (PRD module E); `/lib/schemas` holds Zod types shared by routes and UI |
| AI | Only `/lib/ai` calls Adaption, from `parse` routes. The DB is never touched inside the AI call, and no DB transaction is open while waiting for AI |
| Service role | Not used at runtime (SECURITY.md Section 6) |

### 1.1 Parse flow (route 1), step by step
1. Validate body (1-1000 chars), redact phone numbers.
2. RPC `fn_create_order(customer_label, redacted_message)` -> draft order (status `draft`).
3. Call Adaption (15 s timeout, one retry on invalid JSON), Zod-validate. Insert `ai_extractions` row (user client; status, latency, hash, output).
4. Matcher: per item, RPC `fn_match_candidates(phrase, brand)` and `v_variant_stock` for availability; apply unit/pack/conditional rules in `/lib/matching`.
5. RPC `fn_apply_parse_result(order_id, language, items)` stores lines, derives status (`needs_clarification` or `pending_approval`).
6. On AI failure: skip steps 3-5, return the empty draft with `EXTRACTION_FAILED` so the UI opens the manual builder. Stock is unaffected.

### 1.2 Route handler pattern (Next.js 16 App Router, illustrative)
```ts
// app/api/orders/[id]/confirm/route.ts   [VERIFY: params is a Promise in recent Next versions]
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerClient();             // cookies() is async in Next 16
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('UNAUTHORIZED');

  const body = ConfirmBody.safeParse(await req.json());    // Zod: { version, idempotency_key, acknowledge_low_stock? }
  if (!body.success) return fail('VALIDATION_ERROR', body.error);

  const { data, error } = await supabase.rpc('fn_confirm_order', {
    p_order_id: id,
    p_expected_version: body.data.version,
    p_acknowledge_low_stock: body.data.acknowledge_low_stock ?? false,
  });
  if (error) return mapDbError(error);                     // SQLSTATE -> code (Section 3)
  return ok(data);                                         // data.meta.duplicate_request when a retry
}
```

---

## 2. Conventions

- JSON over HTTPS. All routes require a session. Shop context is server-derived; any `shop_id` in a body is ignored.
- Success: `{ "ok": true, "data": ..., "meta"?: {...} }`. Error: `{ "ok": false, "error": { "code", "message", "details" } }`.
- **Order version** [PRD: "version header"]. For routes that edit or confirm an order the client sends the version it last read. `[PROPOSED]` header name `If-Match: <integer>` for PATCH/POST item routes; for `confirm` it is a body field `version` (D6). Mismatch -> 409 `VERSION_CONFLICT`.
- **Idempotency key:** UUID created per user action, reused on retry (INVENTORY_SYNC.md Section 5). A repeat returns HTTP 200 with `meta.duplicate_request = true` and the stored result.
- `[PROPOSED]` List pagination: `GET /api/orders?status=&limit=50&before=<created_at>`; default limit 50, max 100.
- Quantities are in the variant's `stock_unit` (kg, l, pc, or packs). Money in integer paise.

---

## 3. Error codes and mapping

Business errors are raised inside functions with custom SQLSTATEs and a JSON `DETAIL`; routes translate them.

| Code | HTTP | Source | `details` |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod or `OP006` | field errors |
| `UNAUTHORIZED` | 401 | no valid session | - |
| `NO_SHOP` `[PROPOSED]` | 403 | `OP010`, user has no membership | - |
| `NOT_FOUND` | 404 | `OP007` (also for other shops' ids) | - |
| `INVALID_STATE` | 409 | `OP001` | `{status, allowed[]}` |
| `INSUFFICIENT_STOCK` | 409 | `OP002` | `[{item_id, variant_id, requested, available}]` |
| `UNRESOLVED_ITEMS` | 409 | `OP003` | `[item_id]` |
| `LOW_STOCK_NOT_ACKNOWLEDGED` | 409 | `OP004` | `[{variant_id, available_after, threshold}]` |
| `VERSION_CONFLICT` | 409 | `OP005` | `{current_version}` |
| `RESERVED_CONFLICT` (P1) | 409 | `OP008` | `{variant_id, reserved}` |
| `RECONCILIATION_CONFLICT` (P1) | 409 | `OP009` | variants + affected orders |
| `EXTRACTION_FAILED` | 502 | AI side | - |
| `BUSY` `[PROPOSED]` | 503 | SQLSTATE `55P03` lock timeout | retry hint |
| `INTEGRITY_ERROR` | 500 | CHECK violation `23514` or unexpected unique violation `23505` | request id only; **alert, this means a bug** |
| `INTERNAL_ERROR` | 500 | anything else | request id only |

`DUPLICATE_REQUEST` is not an error: it is `meta.duplicate_request = true` on a 200.

---

## 4. Routes

Priority and numbering as in the PRD. "DB call" is what the route executes.

| # | Method + path | P | DB call | Notes / differences from PRD |
|---|---|---|---|---|
| 1 | POST `/api/orders/parse` | P0 | `fn_create_order`, `fn_match_candidates`, `fn_apply_parse_result`, insert `ai_extractions` | Flow in 1.1 |
| 2 | GET `/api/orders` | P0 | select `orders` | + pagination |
| 3 | GET `/api/orders/:id` | P0 | select `orders`, `order_items`, `v_variant_stock` | `stock[]` = live available per line |
| 4 | POST `/api/orders/:id/items` | P0 | `fn_add_order_item` | `If-Match` version |
| 5 | PATCH `/api/orders/:id/items/:itemId` | P0 | `fn_update_order_item` | `If-Match` version; `remove: true` = soft remove |
| 6 | POST `/api/orders/:id/clarify` | P0 | `fn_clarify_items` | variants must be in the item's candidates; `If-Match` version |
| 7 | POST `/api/orders/:id/clarify` (reply_text) | P1 | AI picks among existing candidate ids, then `fn_clarify_items` | AI cannot add ids |
| 8 | POST `/api/orders/:id/confirm` | P0 | `fn_confirm_order` | body adds `version` (D6) |
| 9 | POST `/api/orders/:id/reject` | P0 | `fn_reject_order` | |
| 10 | POST `/api/orders/:id/cancel` | P0 | `fn_cancel_order` | releases reservation if confirmed |
| 11 | POST `/api/orders/:id/complete` | P0 | `fn_complete_order` | |
| 12 | POST `/api/counter-sales` | P0 | `fn_create_counter_sale` | |
| 13 | GET `/api/inventory?q=&low_stock=` | P0 | select `v_variant_stock` | |
| 14 | GET `/api/catalogue` | P0 | select `v_variant_stock` (active) | |
| 15 | POST `/api/counter-sales/parse` | P1 | AI + matcher, no stock change | |
| 16 | POST `/api/inventory/adjust` | P1 | `fn_adjust_stock` | |
| 17 | POST `/api/reconciliations` | P1 | `fn_create_reconciliation` | preview only |
| 18 | POST `/api/reconciliations/:id/commit` | P1 | `fn_commit_reconciliation` | |
| 19 | POST `/api/inventory/:variantId/verify` | P1 | `fn_verify_stock` | |

---

## 5. Key request/response examples

### 5.1 POST `/api/orders/parse`
Request
```json
{ "message": "bhaiya 2 kg atta aur ek Amul butter bhej do", "customer_label": "Gupta ji" }
```
Response 200
```json
{ "ok": true, "data": {
  "order": { "id": "uuid", "status": "needs_clarification", "version": 3 },
  "items": [
    { "id": "uuid", "line_no": 1, "resolution": "ambiguous", "clarification_reason": "pack_multiple",
      "product_phrase": "atta", "requested_quantity": 2, "requested_unit": "kg",
      "candidate_variant_ids": ["uuid", "uuid"] },
    { "id": "uuid", "line_no": 2, "resolution": "resolved", "variant_id": "uuid", "quantity": 1, "unit_price_paise": 5800 }
  ],
  "clarifications": [
    { "item_id": "uuid", "question": "Aashirvaad Atta kaunsa chahiye? 1) 1 kg - Rs 58  2) 5 kg - Rs 270",
      "options": [ { "variant_id": "uuid", "label": "1 kg", "price_paise": 5800, "available": 12 } ] }
  ] } }
```
AI failure -> HTTP 502, `error.code = "EXTRACTION_FAILED"`, `details.order` = the empty draft so the UI opens the manual builder.

### 5.2 POST `/api/orders/:id/confirm`
Request
```json
{ "version": 5, "idempotency_key": "uuid", "acknowledge_low_stock": true }
```
Success 200
```json
{ "ok": true, "data": {
  "order": { "id": "uuid", "status": "confirmed", "subtotal_paise": 11600, "version": 6 },
  "reserved": [ { "variant_id": "uuid", "quantity": 2 } ],
  "skipped": [ { "item_id": "uuid", "resolution": "skipped_unavailable" } ],
  "low_stock_warnings": [] },
  "meta": { "duplicate_request": false } }
```
Short stock 409
```json
{ "ok": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "Some items are short",
  "details": [ { "item_id": "uuid", "variant_id": "uuid", "requested": 3, "available": 1 } ] } }
```
Nothing is reserved on any error.

### 5.3 POST `/api/counter-sales`
Request
```json
{ "items": [ { "variant_id": "uuid", "quantity": 2 } ], "idempotency_key": "uuid" }
```
Response 200: `{ order: {channel: "counter", status: "completed", ...}, items: [...] }`. A retry with the same key returns the same body with `meta.duplicate_request = true`.
Rules: 1-50 items, `quantity > 0`, packs must be integers, variants active and in the caller's shop, `available >= quantity`.

### 5.4 Complete and cancel
`POST .../complete` and `POST .../cancel` take `{ idempotency_key }` (cancel also `reason?`). Cancel works from `draft`, `needs_clarification`, `pending_approval`, `confirmed`; only the `confirmed` case moves stock.

---

## 6. UI behaviour tied to the API
- Disable the action button after the first click; keep the same `idempotency_key` for retries; after a network error re-fetch before retrying.
- `INSUFFICIENT_STOCK` shows each short line with its available quantity; `VERSION_CONFLICT` reloads the order; `BUSY` offers "Try again".
- Low-stock lines: show the amber warning, require "I have checked the shelf", then send `acknowledge_low_stock: true`.
- Label stock "System stock (recorded)"; never "physical stock".
- Counter sales are never called "offline sales" (AC-17).

---

## 7. What is NOT in this API
Auth endpoints (Supabase handles them), catalogue editing (FUTURE), partial order completion, editing a confirmed order, a bill/invoice endpoint (counter sales are stock records), offline queueing.
