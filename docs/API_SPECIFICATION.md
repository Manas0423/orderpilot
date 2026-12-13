# OrderPilot - API_SPECIFICATION.md

**Status:** documentation contract. Baseline: PRD v0.3 Section 11. Code snippets are illustrative; no application code is modified.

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
| Auth check | Owner routes authenticate the shop owner; anonymous access is limited to allow-listed public catalogue reads. Customer order submit/history/cancel require a verified customer session and order ownership (D44). |
| Reads | `select` on `v_variant_stock`, `orders`, `order_items` through the user client (RLS filters the shop) |
| Writes | **Only `supabase.rpc('fn_...')`**, one RPC per user action. Never several writes from TypeScript for one business action: they would be separate transactions |
| Stock wrappers | `/lib/inventory` is the only module calling stock RPCs (PRD module E); `/lib/schemas` holds Zod types shared by routes and UI |
| AI | Only `/lib/ai` calls Adaption, from `parse` routes. The DB is never touched inside the AI call, and no DB transaction is open while waiting for AI |
| Service role | Not used at runtime (SECURITY.md Section 6) |

### 1.1 Parse flow (route 1), step by step
1. Validate body (1-1000 chars), redact phone numbers.
2. RPC `fn_create_order(customer_label, redacted_message)` -> draft order (status `draft`).
3. Call Adaption under a 15 s total processing deadline including one retry on invalid JSON, Zod-validate. Insert `ai_extractions` row (user client; status, latency, hash, output).
4. Matcher: per item, RPC `fn_match_candidates(phrase, brand)` and `v_variant_stock` for availability; apply unit/pack/conditional rules in `/lib/matching`.
5. RPC `fn_apply_parse_result(order_id, language, items)` stores lines, derives status (`needs_clarification` or `pending_approval`).
6. On AI failure: skip steps 3-5, return the empty draft with `EXTRACTION_FAILED` so the UI opens the manual builder. Stock is unaffected. Every protected mutation is authorized for the shop owner; no staff roles exist (D19).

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

- JSON over HTTPS. Owner routes require an owner session. Anonymous access is limited to D44 public catalogue reads; customer order routes require a verified customer session. For owner routes shop context is server-derived; any `shop_id` in a body is ignored. The MVP has one owner account per shop and no staff roles (D19).
- Success: `{ "ok": true, "data": ..., "meta"?: {...} }`. Error: `{ "ok": false, "error": { "code", "message", "details": {} } }`.
- **Order version** [PRD: "version header"]. For routes that edit or confirm an order the client sends the version it last read. `If-Match: <integer>` for item-edit routes; `confirm` carries a body field `version`. Mismatch -> 409 `VERSION_CONFLICT`.
- **Idempotency key:** UUID created per user action, reused on retry (INVENTORY_SYNC.md Section 5). A same-key/same-payload replay returns HTTP 200 with `meta.duplicate_request = true`. Same-key/different-payload reuse returns `409 DUPLICATE_REQUEST` for counter sales and adjustments only.
- MVP order listing has no pagination parameters; `GET /api/orders` may accept a status filter.
- `GET /api/me` requires a valid session and returns the caller email plus the single shop name and `last_reconciled_at`; no membership returns 403 `NO_SHOP`.
- `GET /api/orders` includes `meta.status_counts` as specified in §4.4; the recommended shop-wide scope is OPEN — USER APPROVAL REQUIRED. `GET /api/inventory?low_stock=true` remains the source for low-stock count.
- Quantities are in the variant's `stock_unit` (kg, l, pc, or packs). Money in integer paise.

---

## 3. Error codes and mapping

Business errors are raised inside functions with custom SQLSTATEs and a JSON `DETAIL`; routes translate them.

| Code | HTTP | Source | `details` |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod or `OP006` | `{ fields: { field: [messages] } }` |
| `UNAUTHORIZED` | 401 | no valid session | `{}` |
| `NO_SHOP` | 403 | `OP010`, user has no membership | `{}` |
| `NOT_FOUND` | 404 | `OP007` (also for other shops' ids) | `{}` |
| `INVALID_STATE` | 409 | `OP001` | `{ current_status, allowed_transitions }` |
| `INSUFFICIENT_STOCK` | 409 | `OP002` | `{ shortages: [{item_id, variant_id, requested, available}] }` |
| `UNRESOLVED_ITEMS` | 409 | `OP003` | `{ unresolved_item_ids: [...] }` |
| `LOW_STOCK_NOT_ACKNOWLEDGED` | 409 | `OP004` | `{ low_stock_lines: [{variant_id, available, threshold}] }` |
| `VERSION_CONFLICT` | 409 | `OP005` | `{ current_version }` |
| `DUPLICATE_REQUEST` | 409 | same idempotency key, different payload on counter sale or adjustment | `{}` |
| `RESERVED_CONFLICT` (P1) | 409 | `OP008` | `{ variants: [{variant_id, reserved}], affected_orders: [{order_id, customer_label, reserved_qty, status}] }` |
| `RECONCILIATION_CONFLICT` (P1) | 409 | `OP009` | `{ variants: [...], affected_orders: [...] }` |
| `EXTRACTION_FAILED` | 502 | AI side | `{ order?: { id, status: "draft" }, manual_mode: true }` |
| `BUSY` | 503 | SQLSTATE `55P03` lock timeout | `{ retryable: true }` |
| `RATE_LIMITED` (proposed) | 429 | public endpoint shared rate limit exceeded | `{ retry_after_seconds }` |
| `INTEGRITY_ERROR` | 500 | CHECK violation `23514` or unexpected unique violation `23505` | `{ request_id }`; **alert, this means a bug** |
| `INTERNAL_ERROR` | 500 | anything else | `{ request_id }` |

A duplicate request is not an error: it returns HTTP 200 with `meta.duplicate_request = true`.

All errors use the same envelope and an object-valued `details`. `RESERVED_CONFLICT` and `RECONCILIATION_CONFLICT` both use `{ variants: [{ variant_id, reserved, counted? }], affected_orders: [{ order_id, customer_label, reserved_qty, status: "confirmed" }] }`; arrays are always properties of this object, never the top-level `details` value.

---

## 4. Routes

Priority and numbering as in the PRD. "DB call" is what the route executes.

| # | Method + path | P | DB call | Notes / differences from PRD |
|---|---|---|---|---|
| 1 | POST `/api/orders/parse` | P0 | `fn_create_order`, `fn_match_candidates`, `fn_apply_parse_result`, insert `ai_extractions` | Flow in 1.1 |
| 2 | GET `/api/orders` | P0 | select `orders` | `data.orders[]`; returns `meta.status_counts`; no pagination; count scope OPEN, recommended shop-wide |
| 3 | GET `/api/orders/:id` | P0 | select `orders`, `order_items`, `v_variant_stock` | Versioned detail and exact `clarifications[]` in §4.6 |
| 4 | POST `/api/orders/:id/items` | P0 | `fn_add_order_item` | `{ variant_id, quantity, unit_price_paise_override? }`; owner-owned editable order; override is explicit and audited; confirmed edit rechecks reservations atomically; `If-Match` version |
| 5 | PATCH `/api/orders/:id/items/:itemId` | P0 | `fn_update_order_item` | `{ variant_id?, quantity?, unit_price_paise_override?, remove?: true }`; explicit non-negative integer paise override; override is audited; confirmed edit rechecks reservations atomically; `If-Match` version; `remove: true` = soft remove |
| 6 | POST `/api/orders/:id/clarify` | P0 | `fn_clarify_items` | owner-owned order; variants must be in candidates; `If-Match` version; confirmed-order edits follow the approved D21 contract in §4.1; replacement-variant price is unspecified |
| 7 | POST `/api/orders/:id/clarify` (reply_text) | P1 | AI picks among existing candidate ids, then `fn_clarify_items` | AI cannot add ids |
| 8 | POST `/api/orders/:id/confirm` | P0 | `fn_confirm_order` | body adds `version` (API-D6; separate from product D6 alias approval) |
| 9 | POST `/api/orders/:id/reject` | P0 | `fn_reject_order` | |
| 10 | POST `/api/orders/:id/cancel` | P0 | `fn_cancel_order` | releases reservation if confirmed |
| 11 | POST `/api/orders/:id/complete` | P0 | `fn_complete_order` | |
| 12 | POST `/api/counter-sales` | P0 | `fn_create_counter_sale` | |
| 13 | GET `/api/inventory?q=&low_stock=` | P0 | select `v_variant_stock` | |
| 14 | GET `/api/catalogue?q=` | P0 | select `v_variant_stock` (active) | Searches name, nullable `name_hi`, variant label and approved aliases; exact response in §4.5 |
| 15 | POST `/api/counter-sales/parse` | P1 | AI + matcher, no stock change | |
| 16 | POST `/api/inventory/adjust` | Required MVP (sequenced after P0) | `fn_adjust_stock` | Bulk actual-count request; owner only; one idempotent atomic operation |
| 17 | POST `/api/reconciliations` | P1 | `fn_create_reconciliation` | preview only |
| 18 | POST `/api/reconciliations/:id/commit` | P1 | `fn_commit_reconciliation` | |
| 19 | POST `/api/inventory/:variantId/verify` | P1 | `fn_verify_stock` | |
| 20 | GET `/api/me` | P0 | authenticated user + shop membership | email, shop name, `last_reconciled_at`; no membership -> `NO_SHOP` 403 |
| 21 | GET `/api/public/shops/:shopSlug/catalogue` | P0 | public catalogue read | shop branding and customer-visible active products/prices with non-numeric availability only; no exact stock/inventory/private data; guests may browse |
| 22 | POST `/api/public/shops/:shopSlug/orders` | P0 | `fn_create_public_order` | verified customer session; name/mobile from verified profile; configured pickup/delivery; show server-derived charge; stock-check requested quantities; creates pending order only, no reservation |
| 23 | GET `/api/catalogue/import-template?format=csv\|xlsx` | P0 | template response | owner-authenticated downloadable template |
| 24 | POST `/api/catalogue/import/preview` | P0 | validate/stage only | returns row-numbered preview; marks invalid and duplicate rows; performs no catalogue writes |
| 25 | POST `/api/catalogue/import/commit` | P0 | `fn_commit_catalogue_import` | `{ preview_id, confirmed: true }`; explicit owner confirmation; whole validated import or none; no idempotency requirement |
| 26 | POST `/api/orders/:id/payments` | P1 MVP | `fn_record_full_payment` | manually record full payment in Cash/UPI/Card/Other; no credit or gateway |
| 27 | GET `/api/orders/:id/receipt?format=pdf` | P1 MVP | receipt projection | on-screen/PDF receipt and native sharing supported by UI; not a GST invoice |
| 28 | GET/POST/PATCH `/api/customers` and `/api/customers/:id` | P1 MVP | customer functions | name/phone, unique phone per shop, archive/restore, name-or-phone search; order customer details remain optional |
| 29 | POST `/api/public/customers/otp` and `/verify` | P0 | selected auth provider (proposal) | customer OTP verification and reusable session; exact provider/runtime contract is unverified |
| 30 | GET `/api/public/customers/me/orders` and `/orders/:id` | P0 | customer-scoped read | complete history, order number/date, items/amount and fulfilment details; ownership enforced |
| 31 | POST `/api/public/shops/:shopSlug/orders/:id/cancel` | P0 | existing cancel state transition | owned Pending (`pending_approval`) order only; no new backend state |
| 32 | GET/POST `/api/public/customers/me/addresses` | P0 | customer-scoped address store (proposal) | saved address selection/add with approved fields and map pin; address persistence schema remains design detail |
| 33 | GET/PATCH `/api/shops/me/storefront` | P0 | owner-authenticated settings (route proposal) | shop name/branding, logo, customer contact, pickup/delivery availability and configured delivery fee |

### 4.1 Confirmed-order edit contract (D21)

`POST /api/orders/:id/items`, `PATCH /api/orders/:id/items/:itemId`, and `POST /api/orders/:id/clarify` accept the `If-Match` version the owner reviewed. For a confirmed order, the approved D21 price rules are:

- Existing confirmed items retain their original `unit_price_paise`; changing quantity alone never changes unit price.
- Catalogue price changes never automatically modify existing confirmed orders.
- Newly added items snapshot the current catalogue price when added.
- The owner may explicitly override an item's price by supplying `unit_price_paise_override` as a non-negative integer. Persist both the prior and resulting price in immutable audit history; omission means preserve the existing snapshot or use current catalogue price for a newly added item.
- Every order-item edit, including edits without a price change, creates an immutable before/after audit event with actor, timestamp and order version. Do not infer a price rule for replacing an existing variant.

For confirmed edits, compare `If-Match` under the order lock; lock affected inventory rows in ascending `variant_id`; calculate net old/new reservation totals; validate positive reservation deltas against `on_hand - reserved`; then apply reservation and ledger effects, item/subtotal/version changes, and the audit event in one transaction. For edits before confirmation, item changes and the audit event still commit together; no stock changes occur. Any validation, version, stock or write failure rolls back all effects. `VERSION_CONFLICT` returns the current version and writes nothing. Reservation shortage returns `INSUFFICIENT_STOCK` and writes nothing.

Half-up-per-line paise rounding remains a technical convention to review against D2; it is not part of the newly approved D21 price rules. Exact price for replacing an existing item with another variant is unspecified and must not be inferred.
### 4.2 Inventory adjustment contract (D39–D43)

`POST /api/inventory/adjust` accepts one or more counted-stock lines in a single request. This is required MVP scope (D42–D43), despite its P1-after-P0 sequencing:

```json
{ "items": [
  { "variant_id": "uuid", "counted_quantity": 17, "reason": { "kind": "predefined", "code": "damaged" } },
  { "variant_id": "uuid", "counted_quantity": 8, "reason": { "kind": "custom", "text": "supplier shortage" } }
], "idempotency_key": "uuid" }
```

Each reason object is mandatory. `kind=predefined` requires an approved code; the candidate code list remains OPEN — USER APPROVAL REQUIRED in `DECISION_LOG.md`. `kind=custom` requires non-empty trimmed text; the proposed maximum is 120 Unicode characters. The server calculates `difference = counted_quantity - previous_on_hand`; clients do not submit a delta or set mode. A count below `reserved` or below zero fails with `RESERVED_CONFLICT` or `VALIDATION_ERROR`. Every line succeeds together or the transaction rolls back entirely (D43). A same-key/same-payload retry returns the stored batch result with `meta.duplicate_request = true`; changed payload returns `409 DUPLICATE_REQUEST`. No-op result persistence is specified in `DATABASE_SCHEMA.md` §3.13. Proposed reversal route: `POST /api/inventory/adjustments/:adjustmentId/reverse` with `{ idempotency_key }`; whether reversal is full-batch and one-time remains OPEN — USER APPROVAL REQUIRED.

Successful response data contains one result per line: `variant_id`, `previous_on_hand`, `counted_quantity`, `difference`, and resulting `on_hand`. A reversal appends an opposite adjustment entry referencing the original; the original audit row remains unchanged (D39).

### 4.3 Catalogue import contract (approved requirements; detail still open)

The owner downloads a CSV or Excel template, uploads a populated file for validation and preview, reviews row-level invalid/duplicate highlights, and explicitly confirms. Preview never writes catalogue/inventory rows. Commit revalidates and uses one database transaction: any invalidity or write failure rolls back the whole import; partial imports are forbidden. Exact template columns, supported XLSX variants, duplicate matching/resolution policy and preview retention/idempotency details remain to be frozen. No invalid row may be silently dropped.

---

### 4.4 A2 — `GET /api/orders` response contract

Request: optional `status` from the order status enum; no pagination. Invalid status returns `400 VALIDATION_ERROR`; missing session returns `401 UNAUTHORIZED`; no shop returns `403 NO_SHOP`.

```json
{
  "ok": true,
  "data": {
    "orders": [{ "id": "uuid", "display_number": "ORD-0001", "status": "pending_approval", "channel": "customer_message", "customer_label": null, "subtotal_paise": 5800, "version": 2, "created_at": "2026-12-12T00:00:00Z" }]
  },
  "meta": { "status_counts": { "draft": 0, "needs_clarification": 0, "pending_approval": 1, "confirmed": 0, "rejected": 0, "cancelled": 0, "completed": 0 } }
}
```

`orders` is always an array (empty shop/filter => `[]`). Each row requires `id`, `display_number`, `status`, `channel`, `subtotal_paise`, `version`, `created_at`; `customer_label` is nullable. `status_counts` is required and always contains every status as a non-negative integer, including zeros. Low-stock count is excluded and remains `GET /api/inventory?low_stock=true`. Whether counts are shop-wide or filtered by `status` is **OPEN — USER APPROVAL REQUIRED**; recommendation: shop-wide, so dashboard counts remain stable when the list is filtered. This recommendation does not change A2 approval.

### 4.5 A3 — `GET /api/catalogue?q=` response contract

`q` is optional, trimmed, 0–100 characters; invalid type/length returns `400 VALIDATION_ERROR`. Empty/whitespace query returns all active catalogue products/variants for the authenticated owner shop. Non-empty query searches product `name`, nullable `name_hi`, variant `label`, and owner-approved `product_aliases`; matching uses the shared normalized search function. No matches returns `products: []`. No pagination is allowed in MVP.

```json
{ "ok": true, "data": { "products": [{ "id": "uuid", "name": "Aashirvaad Atta", "name_hi": null, "brand": null, "category": null, "aliases": ["atta"], "variants": [{ "id": "uuid", "label": "1 kg", "stock_unit": "pack", "price_paise": 5800, "available": 12, "active": true }] }] } }
```

Each product requires `id`, `name`, `name_hi`, `brand`, `category`, `aliases[]`, `variants[]`; `name_hi`, `brand`, `category` are nullable. Each variant requires `id`, `label`, `stock_unit`, `price_paise`, `available`, `active`; `aliases` and `variants` are arrays (empty when none); prices are integer paise; `available` is an owner-only recorded count. Search candidates/returned aliases are limited to saved aliases; unapproved AI suggestions are never exposed as aliases. Errors: `401 UNAUTHORIZED`, `403 NO_SHOP`, `400 VALIDATION_ERROR`.

### 4.6 A4 — `GET /api/orders/:id` response contract

```json
{
  "ok": true,
  "data": {
    "order": { "id": "uuid", "display_number": "ORD-0001", "status": "needs_clarification", "channel": "customer_message", "version": 3, "subtotal_paise": 5800, "customer_label": null, "created_at": "2026-12-12T00:00:00Z" },
    "items": [{ "id": "uuid", "line_no": 1, "resolution": "ambiguous", "product_phrase": "atta", "condition": "none", "quantity": null, "unit_price_paise": null, "variant_id": null, "candidate_variant_ids": ["uuid"], "clarification_reason": "variant" }],
    "clarifications": [{ "item_id": "uuid", "question": "Which size of atta?", "reason": "variant", "options": [{ "variant_id": "uuid", "label": "1 kg", "price_paise": 5800, "stock_unit": "pack", "available": 12 }] }],
    "stock": []
  }
}
```

Order requires `id`, `display_number`, `status`, `channel`, `version`, `subtotal_paise`, `created_at`; `customer_label` is nullable. Item rows require `id`, `line_no`, `resolution`, `condition`, `candidate_variant_ids[]`; `product_phrase`, `quantity`, `unit_price_paise`, `variant_id`, and `clarification_reason` may be null per unresolved state. `clarifications` contains every unresolved line with a clarification reason, ordered by `line_no`; `question` is non-null text; each entry requires `item_id`, `question`, `reason`, and `options[]` (empty when no candidate is available). No unresolved lines => `[]`. Each clarification option requires `variant_id`, `label`, integer `price_paise`, string `stock_unit`, and integer `available`. `stock` is always an array of `{ item_id, variant_id, available, stock_unit }` for resolved items; empty when there are no resolved items. Missing/foreign order ID returns `404 NOT_FOUND`; invalid UUID returns `400 VALIDATION_ERROR`; unauthenticated/no-shop responses are 401/403. Options are DB-generated and contain no unapproved alias suggestions.

### 4.7 Public catalogue access (D44)

Anonymous access is limited to allow-listed shop branding and customer-visible product/variant catalogue and prices. No exact stock counts or private shop/customer data are returned. Online checkout requires OTP-verified customer identity; order submission, history and cancellation require the customer session and ownership checks. Full storefront behavior is specified in §4.9.

### 4.8 Public and adjustment idempotency notes

Public order submission is not covered by AD-1. Proposed duplicate-submit mechanism: client UUID scoped to `(shop_id, operation='public_order')`, canonical request fingerprint and stored acknowledgement; same key/same payload returns the original acknowledgement, same key/different payload returns `409 DUPLICATE_REQUEST`. This behavior is **OPEN — USER APPROVAL REQUIRED** and is not a contract until approved. Public abuse controls should use a shared limiter keyed by client IP and shop slug, request-size limits, and a cooldown; limits/provider remain to be chosen. Import commit has no idempotency requirement; atomicity and explicit confirmation remain mandatory.

### 4.9 Customer storefront API requirements (D44; route mapping is a technical proposal)

Only allow-listed public catalogue/product-detail reads are anonymous. Responses support search by name/brand/category; category and All Products/In Stock filters; price low/high and name A–Z sorts; one card per product with variants; optional description/brand/category; image or placeholder; prices and non-numeric availability (`in_stock` / `out_of_stock`). Product name is mandatory. Never return exact on-hand/reserved/available quantities. Out-of-stock variants show “Out of Stock” and cannot be added; no “Notify Me”. Popularity sorting and reviews/ratings are out of MVP. Product photos uploaded by shopkeepers are optimized/compressed; storage/provider remains unspecified.

Online order routes require the verified customer session. OTP is required for sign-in/sign-up when not already authenticated; successful verification establishes a session reusable across shop-link visits until logout or secure expiry. No guest checkout. Checkout identity is the verified name/mobile. Pickup/delivery choices are constrained by shop configuration. Pickup charge is zero; delivery charge comes from shop configuration and is returned/displayed before submission. Delivery includes a confirmed address with house/flat, street, area, city, landmark and PIN, and a map pin; pin selection/manual adjustment must work without location permission. Customer may select a saved address or add one. No mapping provider is selected. Customer requests cannot set delivery charge, catalogue price, stock, status, shop ID or reservations. Account sections: My Orders, Saved Addresses, My Profile, Help & Support, Logout.

At checkout, validate every requested quantity against live stock without returning exact stock quantities. A conflict returns `409 INSUFFICIENT_STOCK` with no order or stock mutation; owner confirmation repeats validation under the existing lock/version rules before reservation. The owner dashboard receives the successful order as `pending_approval`, which the customer sees as “Pending”. Customer payment is collected by the shopkeeper at pickup/delivery and manually recorded as a full payment using the existing Cash/UPI/Card/Other contract; there is no payment action or gateway in customer checkout.

Customer order list/detail requires ownership by the verified customer and returns complete history indefinitely. Show order number/date, products/final amount and pickup/delivery details. Approved customer labels are Pending, Confirmed, Preparing, Ready for Pickup, Out for Delivery, Completed and Cancelled. These are labels only; map them to existing states without adding backend transitions; intermediate mapping is OPEN — TECHNICAL DECISION REQUIRED. Customer may cancel only an owned `pending_approval` order; action uses existing `pending_approval -> cancelled`. Confirmed self-cancel is denied; owner cancellation remains governed by D20. Reorder is a new independent cart/order: use current catalogue prices and current availability, clearly identify unavailable items without silently adding them, and proceed through normal checkout and confirmation.

Catalogue responses must support name/brand/category search, category filter, All Products/In Stock availability filter, price ascending/descending and name A–Z sorting, one product card per product with variants, and product details. Public product data includes optional short description, brand/category, image reference or placeholder, variants, prices and non-numeric availability. Popularity sort and reviews/ratings are not MVP. Image upload optimization/compression is required; storage/provider is unspecified.

Cart/checkout requirements: multi-product plus/minus/remove controls, persisted cart through refresh and browser restart until placement/clear, item subtotals/product total/separate delivery fee, and pre-submit summary including shop, items/variants/quantities, unit prices/subtotals, pickup/delivery, delivery address if delivery, fee, final payable, pay-at-pickup/delivery, verified customer name/mobile and Place Order. Success returns order number and Pending presentation with View My Order. Server derives all prices/fees and revalidates live stock/prices; client values are not trusted.

Saved addresses include house/flat, street, area, city, landmark and PIN plus map pin. Manual address and pin adjustment remain possible when location permission is denied. Account sections are My Orders, Saved Addresses, My Profile, Help & Support and Logout. Tracking displays order number/date, items/final amount and fulfilment details plus ordinary WhatsApp/Call links. Approved labels are Pending, Confirmed, Preparing, Ready for Pickup, Out for Delivery, Completed and Cancelled; in-app tracking is primary. These labels do not authorize new backend states; map to existing states only, with intermediate mapping OPEN — TECHNICAL DECISION REQUIRED.

Storefront empty/loading/error behavior includes empty cart/Continue Shopping, no results/Clear Filters, skeleton cards, network Retry, out-of-stock/disabled Add, understandable order failure/Retry, and success/order number/Pending/View My Order. Provide shop-specific ordinary `tel:` and WhatsApp links; owner may send manual WhatsApp updates, no automatic Business API notifications. Duplicate-submission behavior, slug lifecycle, privacy notice/retention and public abuse thresholds/provider remain OPEN — USER APPROVAL REQUIRED.

**Approved requirement tension:** exact stock count must not be exposed while cart quantity may not exceed currently available stock. This contract provides non-numeric availability and authoritative server validation, but this alone does not specify how client increments enforce the ceiling. Resolve as OPEN — USER DECISION REQUIRED before implementation.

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
  "details": { "shortages": [ { "item_id": "uuid", "variant_id": "uuid", "requested": 3, "available": 1 } ] } } }
```
Nothing is reserved on any error.

### 5.3 POST `/api/counter-sales`
Request
```json
{ "items": [ { "variant_id": "uuid", "quantity": 2 } ], "idempotency_key": "uuid" }
```
Response 200: `{ "ok": true, "data": { "order": {"channel": "counter", "status": "completed", ...}, "items": [...] }, "meta": {"duplicate_request": false} }`. A retry with the same key and same payload returns the original body with `meta.duplicate_request = true`; the same key with a different payload returns 409 `DUPLICATE_REQUEST`.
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
Auth endpoints (Supabase handles them), catalogue editing beyond approved CSV/Excel import, partial order completion, returns/refunds/exchanges (D18), payment gateway processing and customer credit (D22–D24), GST invoices, offline queueing. Confirmed-order edits follow D21 in §4.1: price snapshots, new-item price, explicit owner override, audit history, version and transactional stock rules; pricing for replacing a variant remains unspecified.
