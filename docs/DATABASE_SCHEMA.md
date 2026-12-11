# OrderPilot - DATABASE_SCHEMA.md

**Status:** DESIGN ONLY. No SQL migrations exist yet. They are generated after you approve this document (Section 11).
**Baseline:** PRD v0.2 (Section 10 schema, 11 API, 12 inventory logic). Nothing here adds a product feature.
**Tags used:** `[PRD]` = taken from your PRD. `[PROPOSED]` = my change or gap-fill, needs your approval (Section 9). `[Q#]` = open question (Section 10) with the default I assumed.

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
  shops ||--o{ shop_members : "has members"
  auth_users ||--o{ shop_members : "belongs to"
  shops ||--o{ products : owns
  products ||--o{ product_aliases : "searched by"
  products ||--o{ product_variants : "sold as"
  product_variants ||--|| inventory : "has stock row"
  product_variants ||--o{ inventory_ledger : "audited by"
  shops ||--o{ orders : owns
  orders ||--o{ order_items : contains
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
**Purpose:** the tenant. **Columns:** `id`, `name`, `default_low_stock` (default 3), `last_reconciled_at`, `created_at`.
**Relationships:** parent of every other business table.
**Writer:** seed (shop creation by users is not in the PRD, see Q1). `last_reconciled_at` is updated by the reconciliation function (P1).

### 3.2 `shop_members`
**Purpose:** which auth user belongs to which shop; the basis of every RLS check.
**Columns:** `shop_id`, `user_id` (-> `auth.users`), `role` (`owner|operator`, same permissions in MVP).
**Keys:** PK `(shop_id, user_id)`. `[PROPOSED]` add `unique (user_id)` because FR-14 says single shop membership and `current_shop_id()` relies on it [Q1].
**Cascade:** deleting a user or shop deletes memberships only.
**Writer:** seed.

### 3.3 `products`
**Purpose:** a sellable item type ("Amul Butter", "Aashirvaad Atta").
**Columns:** `name`, `name_hi`, `brand`, `category`, `allow_pack_multiples` (default false), `active`.
**Keys:** `unique (shop_id, id)` is the target for composite FKs from children.
**Writer:** seed (catalogue editor is FUTURE).

### 3.4 `product_aliases`
**Purpose:** spellings (Latin, Hinglish, Devanagari) that map to a product for the deterministic matcher.
**Columns:** `shop_id`, `product_id`, `alias_norm` (already normalised).
**Keys:** FK `(shop_id, product_id)`; `unique (shop_id, product_id, alias_norm)`.
**Notes:**
- The seed script must compute `alias_norm` with the **same TypeScript normaliser** the matcher uses, otherwise exact matches silently miss.
- Should the product name itself be an alias? Default: yes, the seed adds it [Q10].

### 3.5 `product_variants`
**Purpose:** the unit actually sold and stocked ("1 kg pack", "500 ml", "loose sugar per kg"). Price and stock live at variant level.
**Columns:** `product_id`, `label`, `dimension` (`mass|volume|count`), `sell_mode` (`packaged|loose`), `pack_size_base` (g / ml / pc, packaged only), `stock_unit` (`pack|kg|l|pc`), `price_paise` (per pack, or per `stock_unit` when loose), `sku`, `active`.
**Constraints:** price >= 0; packaged => `pack_size_base > 0` and `stock_unit = 'pack'`; loose => `pack_size_base is null` and `stock_unit in (kg,l,pc)`. [PRD]
`[PROPOSED]` additional check so dimension and unit agree: loose mass => `kg`, loose volume => `l`, loose count => `pc`. The PRD check would accept `dimension=mass, stock_unit=l`.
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
| `low_stock_threshold` | null = use `shops.default_low_stock` |
| `last_stock_verified_at`, `last_reconciled_at` | confidence timestamps |
| `updated_at` | set by functions |
**Constraints:** `on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand` (the last line of defence against overselling).
**Derived:** `available = on_hand - reserved` (never stored).
**Writer:** fn only. Seed inserts rows together with `initial_stock` ledger rows.
**Rule:** every function must raise a clear error if a variant has no inventory row (a missing row must never read as "0 stock, fine").

### 3.7 `inventory_ledger` (append-only audit trail)
**Purpose:** every change to `on_hand` or `reserved`, forever.
| Column | Notes |
|---|---|
| `id` | `bigserial` PK, global ordering |
| `shop_id`, `variant_id` | FK `(shop_id, variant_id)` |
| `txn_type` | `initial_stock, reserve, release, complete_sale, counter_sale, stock_adjustment, reconciliation` |
| `on_hand_delta`, `reserved_delta` | signed; at least one non-zero (CHECK) |
| `on_hand_after`, `reserved_after` | snapshot after the change, lets any row be verified against the inventory at that moment |
| `ref_type`, `ref_id` | `order`, `adjustment`, `reconciliation`, `seed` + the id |
| `reason` | mandatory for `stock_adjustment` (CHECK) |
| `actor_id` | `auth.uid()`; null only for seed. No FK to auth.users, so deleting a user never touches audit history |
| `created_at` | |
**Replay guard:** `unique (shop_id, variant_id, txn_type, ref_id)`. A retry cannot write the same effect twice; functions aggregate duplicate lines of one variant first.
**Immutability:** BEFORE UPDATE/DELETE trigger raises; `[PROPOSED]` also a TRUNCATE guard and `revoke truncate`.
**Writer:** fn only.
**Zero-delta rule:** a reconciliation whose counted value equals `on_hand` writes no ledger row (the CHECK would reject it); it only updates verification timestamps.

### 3.8 `orders`
**Purpose:** both online customer orders (`channel = customer_message`) and counter sales (`channel = counter`). A counter order is a **stock record, not an invoice or bill**; no bill number exists anywhere in the schema.
| Column | Notes |
|---|---|
| `status` | `draft, needs_clarification, pending_approval, confirmed, rejected, cancelled, completed` |
| `raw_message_redacted`, `language`, `customer_label` | phone numbers redacted before storage |
| `subtotal_paise` | recomputed by line-edit functions and at confirm [Q3] |
| `idempotency_key` | used by counter sales. `[PROPOSED]` type `uuid` instead of `text` (Zod already requires UUID) |
| `reason` | reject / cancel reason |
| `version` | optimistic concurrency, +1 on every change |
| `created_by`, `created_at`, `confirmed_at`, `completed_at`, `closed_at` | `closed_at` = reject/cancel time. Counter orders leave `confirmed_at` null |
**Keys:** `unique (shop_id, id)`; partial unique `(shop_id, idempotency_key) where not null`.
**Lifecycle:** transition table in PRD 8.6; enforced inside functions (Section 6, INVENTORY_SYNC.md).
**Writer:** `[PROPOSED]` fn only (see D2). PRD allows direct RLS updates in draft statuses.

### 3.9 `order_items`
**Purpose:** one line per thing the customer asked for, including lines that did not resolve (kept as evidence of what was requested).
**Columns:** `line_no`, `raw_text`, `product_phrase`, `requested_quantity`, `requested_unit`, `brand_hint`, `size_hint` (what AI read), `condition`, `resolution`, `clarification_reason`, `variant_id`, `candidate_variant_ids uuid[]`, `quantity` (in the variant's `stock_unit`), `unit_price_paise`.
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
**Writer:** fn only (`[PROPOSED]`, D2).

### 3.10 `ai_extractions`
**Purpose:** observability of every AI call (status, latency, validated output). **Columns:** `order_id` (nullable), `model`, `status`, `latency_ms`, `input_hash`, `output jsonb`, `error`, `created_at`. `[PROPOSED]` add `created_by uuid` (needed for per-user rate limiting and accountability).
**Flow:** the draft order is created first, then the AI call runs, then the log row is written, so `order_id` is normally set.
**Privacy:** stores a hash plus validated JSON only, never the raw message.
**Writer:** member insert (own shop). No update/delete.

### 3.11 `reconciliation_sessions` and `reconciliation_lines` (P1)
**Purpose:** a count-and-compare session. Lines hold `counted_qty` per variant; `unique (session_id, variant_id)`. Sessions go `open -> committed | abandoned`.
**Writer:** fn only. Tables are created in the first migration set so P1 never needs a schema change.

---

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
| `fn_adjust_stock`, `fn_create_reconciliation`, `fn_commit_reconciliation`, `fn_verify_stock` | P1 | adjust / reconcile |

---

## 6. Row Level Security matrix

RLS is enabled on **every** table. No policy for an operation = that operation is denied. `anon` gets nothing.

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `shops` | member (`is_shop_member(id)`) | none | none | none |
| `shop_members` | own row (`user_id = auth.uid()`) | none | none | none |
| `products`, `product_aliases`, `product_variants` | member | none (seed) | none | none |
| `inventory` | member | none | none | none |
| `inventory_ledger` | member | none | none | none (+ immutable trigger) |
| `orders`, `order_items` | member | none (fn) `[PROPOSED]` | none (fn) `[PROPOSED]` | none |
| `ai_extractions` | member | member, `created_by = auth.uid()` | none | none |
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
| Double deduction on retry | State guard on the order row, ledger unique key, counter-sale idempotency key |
| Cross-shop references | Composite FKs, RLS, membership check in every function |
| Silent drift between inventory and ledger | Single writer, immutable ledger, `inventory_integrity` view run in tests |
| Lost updates on order edits | `orders.version` checked under the order row lock |
| Fractional packs | Functions reject non-integer quantity for packaged variants (the line table cannot see `sell_mode`, so this is a function rule, not a CHECK) |
| Hung requests | `set local lock_timeout` inside functions; timeout surfaces as retryable `BUSY` |

---

## 9. Deviations from PRD v0.2 (all need your approval)

| ID | Change | Reason | If rejected |
|---|---|---|---|
| D1 | `unique (user_id)` on `shop_members` | FR-14 single shop; shop derivation relies on it | Functions need a shop parameter |
| D2 | Orders and order lines are written **only through functions**; no direct UPDATE/INSERT policies | PRD policy lets a member set `draft -> pending_approval` directly (skipping "all required lines resolved"), edit lines without `version`, and change `subtotal`/`created_by` | Keep PRD policies and add a BEFORE UPDATE trigger enforcing transitions, version and protected columns (more code, more tests) |
| D3 | `inventory_integrity` and new views use `security_invoker = true`, include `shop_id` | A default view bypasses RLS | none, this is a security fix |
| D4 | `ai_extractions.created_by` | rate limiting, accountability | no per-user limit |
| D5 | Dimension/stock_unit consistency CHECK on variants | prevents `mass` stored in litres | rely on seed correctness |
| D6 | `confirm` requires the order `version` the operator reviewed | otherwise operator B can change a quantity and operator A's Confirm reserves it unseen | confirm may reserve unreviewed edits |
| D7 | Extra indexes and TRUNCATE guard (Section 7, 3.7) | performance, audit integrity | n/a |
| D8 | `v_variant_stock` view and `fn_match_candidates` function | needed by API routes 3, 13, 14 and matcher | compute in TypeScript (more round trips, no trigram via PostgREST) |
| D9 | `orders.idempotency_key` as `uuid` | type safety | keep `text` |
| D10 | Extra error codes `NO_SHOP` (403) and `BUSY` (503) | no-membership and lock-timeout cases have no PRD code | map to 401 / 500 |
| D11 | Rule: conditional lines are filled only from stock left after required lines | PRD silent when one variant appears in both | any order of evaluation |
| D12 | Optional `line_total_paise` generated column | one rounding implementation [Q3] | compute in functions and TypeScript |

---

## 10. Open questions and the default I assumed

Answer "defaults OK" or override by number. **Q1-Q4 change the SQL; the rest are small.**

| # | Question | Default assumed |
|---|---|---|
| Q1 | How does a user get a shop? Public sign-up or pre-created users? One shop per user? | Sign-ups disabled; seed creates shops and users; one shop per user. A user without a shop sees a "no shop assigned" screen |
| Q2 | Low-stock check at confirm: compare `available` before or after this order's reservation? | After: warn when `available - qty <= threshold` |
| Q3 | Rounding for price x decimal quantity (e.g. 1.250 kg x 8,550 paise)? | Round half up per line to whole paise; subtotal = sum of rounded lines |
| Q4 | Conditional lines: does an ambiguous conditional line (with stock) block approval until chosen/removed? Is a conditional `not_found` stored as `skipped_unavailable`? | Yes, it blocks until chosen or removed; yes, stored as `skipped_unavailable` |
| Q5 | "Handle network failures": is PRD's choice (safe retries, no partial writes, visible banner, no offline queue) what you mean? | Yes, as in PRD 8.8 |
| Q6 | Can the operator override a price on a counter sale? | No, DB price only |
| Q7 | Should a confirmed order's reservation expire or alert when old? | No expiry; the UI shows order age |
| Q8 | Seeded `last_stock_verified_at`: null ("never") or seed time? | Null |
| Q9 | Human-friendly per-shop order number (#1, #2) wanted? | No; use short id + time |
| Q10 | Seed product name as an alias automatically? | Yes |
| Q11 | Retention of `raw_message_redacted` and `ai_extractions`? | Keep for the hackathon, no purge job |
| Q12 | Folder name: you asked for `SQL_MIGRATIONS/`, the PRD and Supabase CLI use `supabase/migrations/` | Generate files in `SQL_MIGRATIONS/` with CLI-style timestamp names so they can be copied unchanged |

---

## 11. Migration plan (to be generated only after approval)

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
| `..._08_fn_order_authoring.sql` | create/apply-parse/add/update/clarify/reject |
| `..._09_fn_stock.sql` | confirm, cancel, complete, counter sale, `fn_match_candidates` |
| `..._10_fn_p1.sql` | adjust, reconciliation, verify (only if P1 time allows) |
| `supabase/seed.sql` (not a migration) | demo shops/users/catalogue, `initial_stock` ledger rows, integrity check at the end |
| `tests/` | RLS isolation, confirm/cancel/complete, concurrency (AC-11), idempotency (AC-13), `inventory_integrity` empty (AC-14) |
