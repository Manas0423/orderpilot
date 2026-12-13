# OrderPilot - DATABASE_SCHEMA.md

**Status:** DESIGN ONLY. No SQL migrations exist yet. If implemented later, the canonical directory is `supabase/migrations/`.
**Baseline:** PRD v0.3 (Section 10 schema, 11 API, 12 inventory logic). Nothing here adds a product feature.
**Tags used:** `[PRD]` = active PRD requirement. `[PROPOSED]` = technical/schema proposal, not a product approval. Historical schema `D#`/`Q#` labels below are unrelated to product D1–D44 and must not be mapped by matching numbers. `DECISION_LOG.md` is authoritative for product decisions.

---

## 1. Design principles

1. **One shop = one isolation boundary.** Every business row carries `shop_id`. Child tables reference parents through composite foreign keys `(shop_id, parent_id)`, so a row can never point at another shop's parent. [PRD]
2. **Stock has one writer.** `inventory` and `inventory_ledger` are changed only by SQL functions. Each function = one transaction = inventory update + ledger rows. [PRD]
3. **The database refuses impossible states.** CHECK constraints make negative stock, negative reservations and `reserved > on_hand` unstorable, even if application code has a bug. [PRD]
4. **One user action = one RPC call.** PostgREST runs each RPC call in a single transaction. Two separate supabase-js calls are NOT atomic. [PROPOSED rule]
5. **AI is outside the trust boundary.** No stock, price or variant is ever decided by AI output. The DB validates every variant and price. [PRD]
6. **Recorded stock, not physical stock.** The ledger can only explain what was recorded. [PRD 12.4]

---

## 2. Entity-relationship diagram

```mermaid
erDiagram
  shops ||--|| shop_members : "owned by one owner"
  auth_users ||--o{ shop_members : "may own one or more shops; membership cardinality remains open"
  shops ||--o{ products : owns
  shops ||--o{ customers : owns
  auth_users ||--o{ customers : "verified storefront identity, when linked"
  shops ||--o{ catalogue_imports : stages
  products ||--o{ product_aliases : "searched by"
  products ||--o{ product_variants : "sold as"
  product_variants ||--|| inventory : "has stock row"
  product_variants ||--o{ inventory_ledger : "audited by"
  shops ||--o{ orders : owns
  orders ||--o{ order_items : contains
  orders ||--o{ order_edit_events : "immutable edit history"
  orders ||--o{ order_payments : records
  product_variants ||--o{ order_items : "referenced by"
  orders ||--o{ ai_extractions : "parse log"
  shops ||--o{ reconciliation_sessions : owns
  reconciliation_sessions ||--o{ reconciliation_lines : contains
  product_variants ||--o{ reconciliation_lines : counted
```

Money = integer paise. Quantities = `numeric(12,3)`. IDs = `uuid` (`gen_random_uuid()`), except `inventory_ledger.id` (`bigserial`, gives a total order of events). [PRD]

---

## 3. Tables

Writers: **seed** = service-role seed script (local/CI only). **fn** = SECURITY DEFINER SQL function called by a logged-in member. **member** = direct insert allowed by RLS.

### 3.1 `shops`
**Purpose:** the tenant and storefront identity/configuration. **Columns:** `id`, `name` (not globally unique), `currency_code` (`INR` in MVP), `public_slug`, `ordering_enabled`, `logo_url` (or approved asset reference), `brand_colours`, `contact_phone`, `pickup_enabled`, `delivery_enabled`, `delivery_fee_paise`, `last_reconciled_at`, `created_at`. `public_slug` lifecycle and asset storage mechanism remain open/technical choices.
**Relationships:** parent of every other business table.
**Additional D1/D10/D12/D14/D44 fields:** owner registration securely creates the shop after verified email; duplicate shop names are allowed; store an INR currency code for MVP while allowing later currencies; add shop-specific storefront identity, branding/contact, ordering enablement, pickup/delivery configuration and delivery fee for D44; slug lifecycle and asset storage remain open/technical choices. `last_reconciled_at` is updated by reconciliation.
**Writer:** seed and server-side registration function.

### 3.2 `shop_members`
**Purpose:** which auth user belongs to which shop; the basis of every RLS check.
**Columns:** `shop_id`, `user_id` (-> `auth.users`), `role = owner`.
**Keys:** PK `(shop_id, user_id)` and unique `shop_id`: one owner per shop (D19). Whether one owner may own multiple shops is not explicitly decided; the current one-shop API assumption remains an open contract point, so `unique(user_id)` is not treated as approved.
**Cascade:** deleting a user or shop deletes memberships only.
**Writer:** seed.

### 3.3 `products`
**Purpose:** a sellable item type ("Amul Butter", "Aashirvaad Atta").
**Columns:** `name` (required), `name_hi`, `short_description`, `brand`, `category`, `image_ref` (optional), `allow_pack_multiples` (default false), `active`.
**Keys:** `unique (shop_id, id)` is the target for composite FKs from children.
**Public catalogue fields (D44):** product name is required; short description, brand and category are optional. Include an optional product-image reference; show a placeholder when absent. Search/filter/sort indexes and image asset storage are technical design. Shopkeeper-uploaded photos must be optimized/compressed.

**Writer:** seed plus approved owner CSV/Excel import. No sample catalogue is inserted at shop creation (D13); catalogue editing beyond import remains FUTURE; import itself is approved MVP with template, validation/preview, highlighted invalid/duplicate rows, explicit owner confirmation and all-or-nothing atomic commit.

### 3.4 `product_aliases`
**Purpose:** spellings (Latin, Hinglish, Devanagari) that map to a product for the deterministic matcher.
**Columns:** `shop_id`, `product_id`, `alias_norm` (already normalised), approval provenance for owner-approved AI suggestions.
**Keys:** FK `(shop_id, product_id)`; `unique (shop_id, product_id, alias_norm)`.
**Notes:**
- The seed script must compute `alias_norm` with the **same TypeScript normaliser** the matcher uses, otherwise exact matches silently miss.
- AI alias suggestions are staged and require owner approval before insertion (D6); AI never writes aliases directly.
- Whether the canonical product name is also stored as a normalized alias is a technical detail; it is separate from AI-suggested aliases, which require owner approval (D6).

### 3.5 `product_variants`
**Purpose:** the unit actually sold and stocked ("1 kg pack", "500 ml", "loose sugar per kg"). Price and stock live at variant level.
**Columns:** `product_id`, `label`, `dimension` (`mass|volume|count`), `sell_mode` (`packaged|loose`), `pack_size_base` (g / ml / pc, packaged only), `stock_unit` (common units plus a shop-defined custom unit), `price_paise` (integer paise per pack or stock unit), `sku`, `active`.
**Constraints:** price >= 0; packaged => `pack_size_base > 0` and `stock_unit = 'pack'`; loose => `pack_size_base is null` and `stock_unit` is a valid common or owner-defined unit (D16). Exact custom-unit validation and dimension mapping are technical details to freeze.
**Deactivation:** rows are never deleted, only `active=false` (order history keeps pointing at them).
**Writer:** seed.

### 3.6 `inventory`
**Purpose:** current stock per variant. Exactly one row per variant.
| Column | Notes |
|---|---|
| `variant_id` | PK; FK `(shop_id, variant_id)` -> `product_variants(shop_id, id)` |
| `shop_id` | denormalised for RLS and composite FK |
| `on_hand` | `>= 0`. Physically on the shelf as recorded |
| `reserved` | `>= 0`. Held by confirmed, not-yet-completed orders |
| `low_stock_threshold` | owner-set per variant; no automatic/global threshold (D35) |
| `last_stock_verified_at`, `last_reconciled_at` | confidence timestamps |
| `updated_at` | set by functions |
**Constraints:** `on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand` (the last line of defence against overselling).
**Derived:** `available = on_hand - reserved` (never stored).
**Writer:** fn only. Seed inserts rows together with `initial_stock` ledger rows.
**Rule:** every function must raise a clear error if a variant has no inventory row (a missing row must never read as "0 stock, fine").

### 3.7 `inventory_ledger` (append-only audit trail)
**Purpose:** every change to `on_hand` or `reserved`, retained indefinitely (D37).
| Column | Notes |
|---|---|
| `id` | `bigserial` PK, global ordering |
| `shop_id`, `variant_id` | FK `(shop_id, variant_id)` |
| `txn_type` | `initial_stock, reserve, release, complete_sale, counter_sale, stock_adjustment, reconciliation` |
| `on_hand_delta`, `reserved_delta` | signed; at least one non-zero (CHECK) |
| `on_hand_after`, `reserved_after` | snapshot after the change, lets any row be verified against the inventory at that moment |
| `ref_type`, `ref_id`, `reversal_of_ledger_id` | source operation reference; reversal row points directly to original adjustment ledger row via nullable self-FK, unique when non-null; reversal of reversal is forbidden (PROPOSED; D39) |
| `reason_kind`, `reason_code`, `reason_text` | required for `stock_adjustment` rows; null for unrelated ledger event types. Kind is `predefined` or `custom`. Candidate codes are OPEN in DECISION_LOG; custom text is non-empty/trimmed (proposed max 120 chars). Preserve submitted reason in adjustment history (D36/D40) |
| `actor_id` | `auth.uid()`; null only for seed. No FK to auth.users, so deleting a user never touches audit history |
| `created_at` | |
**Effect guard:** `unique (shop_id, variant_id, txn_type, ref_id)` prevents repeating the same stock effect; it does not store a replay response. Reversal source has a separate unique reference to prevent repeated reversal. Functions aggregate duplicate lines of one variant first.
**Immutability:** BEFORE UPDATE/DELETE trigger raises; `[PROPOSED]` also a TRUNCATE guard and `revoke truncate`.
**Writer:** fn only.
**Zero-delta rule:** a counted adjustment whose actual count equals `on_hand` writes no stock ledger delta. The idempotency record stores its successful result so same-key retries replay. Reconciliation with zero difference only updates verification timestamps.

### 3.8 `orders`
**Purpose:** manual-message orders, authenticated public-catalogue orders (D44), and counter sales. Channels distinguish `customer_message`, `public_catalogue`, and `counter`. A public order references the verified customer/shop customer record, stores fulfillment choice and (for delivery) address/map coordinates, snapshots the configured delivery fee, starts `pending_approval`, and cannot reserve until owner confirmation. Store a human-readable display number unique per shop (D5), while UUID remains the internal key. Counter orders remain stock records; customer receipts are not GST invoices (D15/D32).
| Column | Notes |
|---|---|
| `status` | `draft, needs_clarification, pending_approval, confirmed, rejected, cancelled, completed` |
| `raw_message_redacted`, `language`, `customer_label` | phone numbers redacted before AI; retention policy for stored order message remains to define |
| `customer_id` | nullable shop-scoped saved customer link; public storefront orders require the authenticated customer identity to be linked (D25/D26) |
| `fulfillment_method`, `delivery_fee_paise` | `pickup` or `delivery`; pickup fee is 0; delivery fee is snapshotted from shop configuration and shown before submission (D44) |
| `delivery_address`, `delivery_latitude`, `delivery_longitude` | required for delivery, null for pickup; customer-entered/manual pin supported without requiring location permission (D44) |
| `subtotal_paise` | sum of line totals recomputed by edit/confirm functions; half-up per-line paise rounding is a technical convention to review; never round to whole rupees (D2) |
| Idempotency | no key stored on order; authoritative AD-1 record is `mutation_idempotency` described in §3.13 |
| `reason` | reject / cancel reason |
| `version` | optimistic concurrency, +1 on every change |
| `created_by`, `created_at`, `confirmed_at`, `completed_at`, `closed_at` | `closed_at` = reject/cancel time. Counter orders leave `confirmed_at` null |
**Keys:** `unique (shop_id, id)`; counter-sale key uniqueness and replay are enforced by `mutation_idempotency` `(shop_id, operation, idempotency_key)`.
**Lifecycle:** transition table in PRD 8.6; enforced inside functions (Section 6, INVENTORY_SYNC.md).
**Writer:** functions only; approved under AD-2. No direct-write/trigger fallback. A confirmed-order edit updates order lines, inventory reservations, ledger, and `order_edit_events` in one function transaction (D21).

### 3.9 `order_items`
**Purpose:** one line per thing the customer asked for, including lines that did not resolve (kept as evidence of what was requested). Store actual counter-sale line price in paise when a shopkeeper overrides catalogue price (D3); keep catalogue variant price unchanged.
**Columns:** `line_no`, `raw_text`, `product_phrase`, `requested_quantity`, `requested_unit`, `brand_hint`, `size_hint` (what AI read), `condition`, `resolution`, `clarification_reason`, `variant_id`, `candidate_variant_ids uuid[]`, `quantity` (in the variant's `stock_unit`), `unit_price_paise`. For confirmed orders, existing item prices persist, new items snapshot current catalogue price, and explicit owner overrides are allowed (D21). Public orders link to the authenticated customer; customer order visibility is scoped to that identity and the owning shop. Immutable edit audit events preserve every edit and price override; see §3.13.
**Keys:** FK `(shop_id, order_id)` ON DELETE CASCADE; FK `(shop_id, variant_id)`; `unique (order_id, line_no)`; CHECK: `resolved` requires variant, quantity > 0 and price.
**`candidate_variant_ids`:** arrays cannot carry FKs. The function that writes it must verify every id exists in the same shop and is active.
`[PROPOSED]` optional generated column `line_total_paise = round(quantity * unit_price_paise)` (half away from zero, null-safe) to implement Q3 in one place.

| `resolution` | Meaning | Blocks `pending_approval`? | Affects stock? |
|---|---|---|---|
| `resolved` | one variant, valid quantity | no | yes (reserve/complete) |
| `ambiguous` | operator must choose / enter quantity | yes if required | no |
| `not_found` | nothing in catalogue | yes if required | no |
| `skipped_unavailable` | conditional line not available | never | no |
| `removed` | operator removed the line | never | no |

*Required line* = `condition = 'none'` and `resolution <> 'removed'`. Conditional handling is my reading of PRD 8.4 [Q4]. An order with zero `resolved` lines cannot be confirmed [PROPOSED rule].
**Order status derivation:** after any line change in an editable status, if any required line is `ambiguous` or `not_found` the order is `needs_clarification`, otherwise `pending_approval` (or `draft` while it has no lines).
**Writer:** functions only; approved under AD-2.

### 3.10 `ai_extractions`
**Purpose:** limited observability of every AI call (status, latency, redacted original customer message, extracted structured output and relevant error) under D7. Retain logs 30 days then delete automatically (D9); do not retain full prompts/model traces by default. **Columns:** `order_id` (nullable), `model`, `status`, `latency_ms`, `input_hash`, `redacted_message`, `output jsonb`, `error`, `created_by`, `created_at`, `expires_at`.
**Flow:** the draft order is created first, then the AI call runs, then the log row is written, so `order_id` is normally set.
**Privacy:** retains only the redacted message and validated extraction; no full prompt/model trace. Purge policy is 30 days. Retention of the redacted message separately on the order is undecided.
**Writer:** member insert (own shop). No update/delete.

### 3.11 `reconciliation_sessions` and `reconciliation_lines` (P1)
**Purpose:** a count-and-compare session. Lines hold `counted_qty` per variant; `unique (session_id, variant_id)`. Sessions go `open -> committed | abandoned`.
**Writer:** fn only. Tables are created in the first migration set so P1 never needs a schema change.

### 3.12 Approved customer, payment, receipt and import data
- **`customers` (D25–D30):** shop-scoped name and phone, required when saving a customer, optional link from an order, unique `(shop_id, normalized_phone)`, archive state; restoration reuses the same row. D25/D26 make customer details optional on owner-created orders. D44 public checkout separately requires verified customer name/mobile; the authenticated public order must link to that customer identity. Search by name or phone. Permanent customer deletion is outside MVP.
- **Saved addresses (D44, proposed schema):** customer-scoped records for house/flat, street, area, city, landmark, PIN and map-pin coordinates; reads/writes require verified identity and ownership. Exact table normalization and map provider are technical choices.
- **Customer identity link (D44, proposed schema):** use the selected auth system’s verified customer identity/session; do not store OTP codes. Link verified identity to shop-scoped customer data and order ownership. Public checkout requires verified name/mobile; owner-created counter/walk-in guest orders remain allowed. Auth provider/session implementation remains a runtime choice, not verified here.
- **Shop storefront settings (D44):** shop-level brand name (existing `shops.name`), logo asset reference, colour configuration, shop contact phone, pickup/delivery availability and delivery charge. Logo storage mechanism is not selected.
- **Delivery/order data (D44):** store fulfillment method, delivery fee snapshot, verified customer identity, order number/date, products and final amount. Delivery address captures house/flat, street, area, city, landmark and PIN plus latitude/longitude map pin; save/select addresses for the customer. Exact normalized table layout is technical design; fee is server-derived from shop configuration. No map vendor is assumed. Account sections are exactly My Orders, Saved Addresses, My Profile, Help & Support and Logout.
- **`order_payments` (D22–D24):** shop/order-scoped manual payment entries, amount in paise and method enum `cash|upi|card|other`. The latest D23 decision excludes partial payments, balances and pay-later; only full payment is accepted. No gateway state or refund entry is in MVP. Exact payment timing/endpoint details remain to specify.
- **Receipts (D32–D33):** derive screen/PDF receipts from order, shop, line and payment data; receipt is not a GST invoice. A separate immutable receipt table is not required by the approved scope.
- **`catalogue_imports` / staged rows:** hold uploaded file parsing results and row-level errors/duplicate flags before owner confirmation. Preview writes no catalogue data. Commit revalidates and inserts all rows in one transaction or none. Import idempotency is not an approved requirement. Exact row columns, duplicate resolution and XLSX parser support remain undecided.
- **`alias_suggestions` (D6):** candidate aliases are not searchable/persisted catalogue aliases until an owner approves them; the exact source/model metadata is technical detail.

---

### 3.13 Proposed technical records (not product approval)

**`mutation_idempotency`** (PROPOSED): `(shop_id, operation, idempotency_key)` primary/unique key; `payload_sha256`; canonicalization version; stored HTTP status and response JSON; created timestamp; `completed_at`. Operations are constrained to `counter_sale` and `inventory_adjust` for AD-1. Insert the record and business mutation in the same transaction. Retain record and replay body indefinitely by default; no automatic expiry/cleanup. A no-op adjustment stores a result despite having no ledger row. Same key/same payload returns stored success plus `meta.duplicate_request=true`; different hash returns 409 `DUPLICATE_REQUEST`. If records are ever purged, the key is treated as new and duplicate protection is lost; purge requires an explicit retention decision.

Canonical request hash is SHA-256 of UTF-8 canonical JSON after validation/default application, excluding transport-only fields. Include operation and canonicalization version in hash input. Scope key by shop and operation. For an adjustment, sort lines by `variant_id` for canonicalization because the batch is set-like; reject repeated variant IDs before hashing. Counter-sale line order remains significant because it determines receipt/order line order. Unique-key conflict serializes concurrent submissions; after the first transaction commits, the contender compares hashes and replays or returns 409. If the first transaction rolls back, its key reservation rolls back too. Store stable response body without the replay marker; add `meta.duplicate_request=true` only on a replay.

Lifecycle confirm/cancel/complete remain state-guarded as AD-1 specifies; they do not gain full key/payload mismatch detection. Replay returns the semantic result from persisted order/ledger state with `meta.duplicate_request=true` only for an already-successful matching transition; otherwise return `INVALID_STATE`. Confirm checks replay before stale-version validation.

**`order_edit_events` (required by D21; proposed schema):** append-only event rows record every order-item edit and every explicit price override. Store `shop_id`, `order_id`, actor, event timestamp, order version before/after, affected item ID, change kind, and immutable before/after snapshots of the changed item fields (including quantity, variant and `unit_price_paise` when applicable). Insert the event in the same database function transaction as item/subtotal/version changes and stock reservation/ledger updates. Retain audit events with the order history; no automatic cleanup. No update/delete access; RLS restricts reads to the owning shop and writes to the authorized edit functions. This table is audit history, not a new user-facing screen. Counter-sale price override audit follows D3's sale record and is not changed by D21.

**Adjustment reversal fields (PROPOSED):** `reversal_of_ledger_id` references the original `stock_adjustment` row and is unique when non-null, with a composite consistency check for matching shop/variant. This direct row link and uniqueness are proposed technical mechanics, not product-approved batch granularity. Proposed route `POST /api/inventory/adjustments/:adjustmentId/reverse`. A full batch reversal creates one opposite row per original row in one transaction. Already-reversed rows, reversal rows, and non-adjustment rows are rejected; any stock/reservation conflict rolls back the entire reversal. Preserve ledger rows indefinitely (D37). Full-batch vs line-level scope and one-time rule remain OPEN — USER APPROVAL REQUIRED.

**Public order actor/data fields (PROPOSED):** allow `created_by` null only for `public_catalogue` orders; add only the checkout fields approved by the user. D44 has approved verified name/mobile, fulfillment choice, delivery fee, full delivery address and map pin. Technical identity linkage and normalized storage layout remain design details; privacy handling beyond indefinite order history remains open. The PRD schema sample is aligned to the null-creator exception but does not invent customer columns.

**`public_order_submissions` (separate proposal, not AD-1):** if the duplicate-submit UX is approved, store `(shop_id, submission_id)` unique, payload hash, resulting `order_id`, and minimal acknowledgement. Commit submission record and order in one transaction. Retain at least for the shop order history; expiry and customer-visible behavior remain OPEN. Without approval, do not require a submission ID. Public submission uses a shop-scoped, operation-scoped client request UUID for duplicate suppression only if that behavior is approved; it is separate from AD-1.

## 4. Derived objects (no new data)

| Object | Purpose |
|---|---|
| `v_variant_stock` `[PROPOSED]` | join of product + variant + inventory with `available` and `low_stock`; backs `GET /api/inventory`, `/api/catalogue`, per-line stock on the order page. `security_invoker = true` so RLS applies |
| `inventory_integrity` [PRD] | rows where inventory differs from the ledger sum. `[PROPOSED]` fixes: add `shop_id`; create with `security_invoker = true`. A plain view runs as its owner and would **bypass RLS and expose every shop's stock** |
| `fn_match_candidates(phrase, brand)` `[PROPOSED]` | read-only function doing exact-alias then trigram lookup. PostgREST cannot express `%`/`similarity()`, and the matcher needs it |

---

## 5. Functions (summary; contracts and pseudocode in INVENTORY_SYNC.md)

All are `SECURITY DEFINER`, `set search_path = ''`, derive the shop from `auth.uid()`, and are the only way to change orders and stock.

| Function | Priority | Touches stock? |
|---|---|---|
| `current_shop_id()`, `is_shop_member(shop)` | P0 | no (helpers) |
| `fn_create_order(customer_label, redacted_message)` | P0 | no |
| `fn_apply_parse_result(order, language, items jsonb)` | P0 | no |
| `fn_add_order_item`, `fn_update_order_item`, `fn_clarify_items` | P0 | no (use `version`) |
| `fn_reject_order` | P0 | no |
| `fn_confirm_order` | P0 | reserve |
| `fn_cancel_order` | P0 | release if confirmed |
| `fn_complete_order` | P0 | consume |
| `fn_create_counter_sale` | P0 | deduct |
| `fn_adjust_stock` (bulk), `fn_create_reconciliation`, `fn_commit_reconciliation`, `fn_verify_stock` | required MVP adjustment; reconciliation scope as PRD | counted adjustments / reconcile |

---

## 6. Row Level Security matrix

RLS is enabled on **every** table. No policy for an operation = that operation is denied. `anon` has no direct table access; narrowly scoped public catalogue reads are permitted for D44. Customer order writes/history/cancellation require verified customer identity; they are not anonymous.

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `shops` | member (`is_shop_member(id)`); public function returns only public shop fields | none | none | none |
| `shop_members` | own row (`user_id = auth.uid()`) | none | none | none |
| `products`, `product_aliases`, `product_variants` | member | none (seed) | none | none |
| `inventory` | member | none | none | none |
| `inventory_ledger` | member | none | none | none (+ immutable trigger) |
| `orders`, `order_items` | shop owner or verified customer for owned orders (via scoped functions/RLS) | none (function only; approved AD-2) | none (function only; approved AD-2) | none |
| `order_edit_events` | member | none (D21 edit functions only) | none (append-only) | none (append-only) |
| `ai_extractions` | member | member, `created_by = auth.uid()` | none | none |
| `customers`, `order_payments`, `catalogue_imports`, staged rows, `alias_suggestions` | shop member; customer reads own linked order data only through customer API/function | none (functions only) | none (functions only) | none |
| `reconciliation_*` | member | none (fn) | none (fn) | none |

Privileges are removed in addition to policies (defence in depth): `revoke insert, update, delete, truncate` on all tables from `anon, authenticated`, then grant back only what is listed. Details and the Supabase default-privileges trap are in SECURITY.md.

---

## 7. Indexes

| Index | Why |
|---|---|
| `shop_members(user_id)` (+ unique, proposed) | every RLS check and `current_shop_id()` |
| `product_aliases(shop_id, alias_norm)` | exact alias match [PRD] |
| GIN trigram on `product_aliases(alias_norm)` | fuzzy match [PRD]. In Supabase `pg_trgm` is usually installed into the `extensions` schema, so the opclass must be schema-qualified [TEST] |
| `product_variants(shop_id, product_id) where active` | candidate lookup [PRD] |
| `orders(shop_id, status, created_at desc)` | order tabs [PRD] |
| `order_edit_events(shop_id, order_id, created_at)` | ordered edit/audit history for an order (D21) |
| partial unique `orders(shop_id, idempotency_key)` | counter-sale idempotency [PRD] |
| `order_items(shop_id, variant_id) where variant_id is not null` `[PROPOSED]` | "which confirmed orders hold this variant" (reconciliation conflicts, P1) |
| `inventory_ledger(shop_id, variant_id, created_at)` | stock history per variant [PRD] |
| `inventory_ledger(shop_id, ref_id)` `[PROPOSED]` | "what did this order do to stock" |
| `ai_extractions(shop_id, order_id)` `[PROPOSED]` | FK lookup |
| `inventory(shop_id)` `[PROPOSED]` | inventory list |
At about 30 products most queries are tiny; the indexes that matter for correctness are the unique ones.

---

## 8. Constraints and transaction safety (summary)

| Risk | Protection |
|---|---|
| Overselling under concurrency | Row locks (`FOR UPDATE`, ordered by `variant_id`) + availability re-check after the lock + CHECK `reserved <= on_hand` |
| Partial updates | All stock logic inside one function/transaction; any exception rolls back everything |
| Double deduction on retry | State guard on lifecycle actions; `mutation_idempotency` key/payload comparison for counter sales and adjustments; ledger unique key is a final guard, not replay storage |
| Cross-shop references | Composite FKs, RLS, membership check in every function |
| Silent drift between inventory and ledger | Single writer, immutable ledger, `inventory_integrity` test/internal view (no UI page) |
| Lost updates on order edits | `orders.version` checked under the order row lock |
| Fractional packs | Functions reject non-integer quantity for packaged variants (the line table cannot see `sell_mode`, so this is a function rule, not a CHECK) |
| Hung requests | Proposed `set local lock_timeout = '3s'`; map SQLSTATE `55P03` to retryable `BUSY` (503); technical default only, runtime unverified |

---

## 9. Historical schema proposals (non-normative; superseded where they conflict)

The following proposal table predates the recovered product decision log. Its `D#` and `Q#` identifiers are legacy labels, not product decision IDs; its default choices are not approvals. Do not implement a row as a requirement where it conflicts with `DECISION_LOG.md` or active PRD v0.3. The rows are retained as historical design context.

**AD-1 payload comparison:** counter sales and stock adjustments detect same-key/different-payload reuse. The proposed `mutation_idempotency` table in §3.13 gives storage mechanics, including no-op adjustment replay. This is a technical default, not proof of implementation. Lifecycle confirm/cancel/complete remain state-guarded without full mismatch detection. Import atomicity is required; import idempotency is not approved.


| Legacy label | Change | Reason | If rejected |
|---|---|---|---|
| D1 | `unique (user_id)` on `shop_members` | FR-14 single shop; shop derivation relies on it | Functions need a shop parameter |
| D2 | APPROVED AD-2: orders and order lines are written **only through functions**; no direct UPDATE/INSERT policies | Direct writes can skip lifecycle checks, versioning, and protected-column rules | Direct-write/trigger fallback rejected |
| D3 | `inventory_integrity` and new views use `security_invoker = true`, include `shop_id` | A default view bypasses RLS | none, this is a security fix |
| D4 | `ai_extractions.created_by` | rate limiting, accountability | no per-user limit |
| D5 | Dimension/stock_unit consistency CHECK on variants | prevents `mass` stored in litres | rely on seed correctness |
| API-D6 (legacy schema proposal label; not product D6) | APPROVED: `confirm` requires the order `version` the owner reviewed; replay is checked before version validation | Prevents confirming an order version the owner did not review | — |
| D7 | Extra indexes and TRUNCATE guard (Section 7, 3.7) | performance, audit integrity | n/a |
| D8 | `v_variant_stock` view and `fn_match_candidates` function | needed by API routes 3, 13, 14 and matcher | compute in TypeScript (more round trips, no trigram via PostgREST) |
| D9 | `orders.idempotency_key` as `uuid` | type safety | keep `text` |
| API-D10 (legacy schema proposal label; not product D10) | APPROVED IN PRINCIPLE: `NO_SHOP` (403) and retryable `BUSY` (503) | no-membership and lock-timeout cases | Verify technical SQLSTATE/HTTP mapping and retry guidance |
| D11 | Rule: conditional lines are filled only from stock left after required lines | PRD silent when one variant appears in both | any order of evaluation |
| D12 | Optional `line_total_paise` generated column | one rounding implementation [Q3] | compute in functions and TypeScript |

---

## 10. Historical schema questions (non-normative defaults)

These are historical proposal defaults, not approved requirements. **Q1-Q4 would change the SQL; confirm any still-needed design choices against `DECISION_LOG.md` before implementation.**

| # | Question | Default assumed |
|---|---|---|
| Q1 | How does a user get a shop? Public sign-up or pre-created users? One shop per user? | Sign-ups disabled; seed creates shops and users; one shop per user. A user without a shop sees a "no shop assigned" screen |
| Q2 | Low-stock evaluation and gate | Evaluate the approved low-stock condition against current pre-reservation availability (`available <= threshold`) and obtain acknowledgement before any reservation write. |
| Q3 | Rounding for price x decimal quantity (e.g. 1.250 kg x 8,550 paise)? | Round half up per line to whole paise; subtotal = sum of rounded lines |
| Q4 | Conditional lines: does an ambiguous conditional line (with stock) block approval until chosen/removed? Is a conditional `not_found` stored as `skipped_unavailable`? | Yes, it blocks until chosen or removed; yes, stored as `skipped_unavailable` |
| Q5 | "Handle network failures": is PRD's choice (safe retries, no partial writes, visible banner, no offline queue) what you mean? | Yes, as in PRD 8.8 |
| Q6 | Can the operator override a price on a counter sale? | No, DB price only |
| Q7 | Should a confirmed order's reservation expire or alert when old? | No expiry; the UI shows order age |
| Q8 | Seeded `last_stock_verified_at`: null ("never") or seed time? | Null |
| Q9 | Human-friendly per-shop order number (#1, #2) wanted? | No; use short id + time |
| Q10 | Seed product name as an alias automatically? | Yes |
| Q11 | Retention of `raw_message_redacted` and `ai_extractions`? | Keep for the hackathon, no purge job |
| Q12 | Canonical migration folder | `supabase/migrations/` (canonical; use consistently) |

---

## 11. Migration plan (documentation only; no migrations executed)

**Error/replay contract:** function errors use the API error envelope. Stock conflicts use `{ variants, affected_orders }`. AD-1 counter-sale and adjustment replay follows §3.13; a no-op batch has a durable stored result. Every adjustment ledger row retains reason, delta and after-value; a reversal appends the opposite effect and never edits the original, with proposed direct self-reference and uniqueness protection (§3.13).

Applied in this order. Each file is immutable once applied; fixes go in a new file.

| File | Contents |
|---|---|
| `..._01_extensions_helpers.sql` | `pg_trgm` (schema-qualified), `current_shop_id()`, `is_shop_member()` |
| `..._02_core_catalogue.sql` | shops, shop_members, products, aliases, variants |
| `..._03_inventory_ledger.sql` | inventory, ledger, immutability + TRUNCATE guard |
| `..._04_orders.sql` | orders, order_items, ai_extractions |
| `..._05_reconciliation_tables.sql` | P1 tables |
| `..._06_views_indexes.sql` | `v_variant_stock`, `inventory_integrity`, remaining indexes |
| `..._07_rls_grants.sql` | enable RLS, policies, privilege revokes (incl. default privileges), function grants |
| `..._08_fn_order_authoring.sql` | create/apply-parse/add/update/clarify/reject; confirmed-owner edits atomically adjust reservations |
| `..._09_fn_stock.sql` | confirm, cancel, complete, counter sale, `fn_match_candidates` |
| `..._10_fn_inventory_mvp.sql` | counted single/bulk adjustment + reversal support, reconciliation, verify; adjustment is required MVP scope |
| `supabase/seed.sql` (not a migration) | demo shops/users/catalogue, `initial_stock` ledger rows, integrity check at the end |
| `tests/` | RLS isolation, confirm/cancel/complete, concurrency (AC-11), idempotency (AC-13), `inventory_integrity` empty (AC-14) |
