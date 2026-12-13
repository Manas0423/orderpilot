# OrderPilot - INVENTORY_SYNC.md

**Status:** design. Pseudocode below is **not** final SQL. Baseline: PRD v0.3 Sections 8.6-8.9, 10.3-10.4, 12.

Error payloads use the canonical `{ ok: false, error: { code, message, details } }` envelope from `API_SPECIFICATION.md`. Both `RESERVED_CONFLICT` and `RECONCILIATION_CONFLICT` return object-valued `details` containing `variants` and `affected_orders`. Replayed successful mutations use `meta.duplicate_request = true`.

---

## 1. Model

```
available = on_hand - reserved          (never stored)
on_hand   = recorded units on the shelf
reserved  = units promised to confirmed, not yet completed online orders
```

| Event | on_hand | reserved | Ledger `txn_type` |
|---|---|---|---|
| Owner confirms a message or public-catalogue order | 0 | +qty | `reserve` |
| Confirmed order cancelled | 0 | -qty | `release` |
| Confirmed order completed | -qty | -qty | `complete_sale` |
| Counter sale recorded | -qty | 0 | `counter_sale` |
| Counted single/bulk adjustment (MVP required) | `counted - previous on_hand` | 0 | `stock_adjustment` |
| Reconciliation commit (P1) | +/-N | 0 | `reconciliation` |
| Seed | +N | 0 | `initial_stock` |

Only `resolved` lines touch stock. `skipped_unavailable`, `removed`, `ambiguous`, `not_found` never do.

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> needs_clarification
  draft --> pending_approval
  needs_clarification --> pending_approval
  pending_approval --> needs_clarification
  pending_approval --> confirmed: RESERVE
  confirmed --> confirmed: OWNER_EDIT (versioned; reservations rechecked atomically)
  confirmed --> completed: CONSUME
  confirmed --> cancelled: RELEASE
  draft --> rejected
  needs_clarification --> rejected
  pending_approval --> rejected
  draft --> cancelled
  needs_clarification --> cancelled
  pending_approval --> cancelled
```
`rejected`, `cancelled`, `completed` are terminal. An owner may edit a confirmed order in place under D21; each successful edit increments the version and atomically updates reservations/ledger. Other invalid transitions return `INVALID_STATE`.

---

## 2. Invariants (what the tests assert)

| # | Invariant | Enforced by |
|---|---|---|
| I1 | `on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand` at all times | CHECK constraints |
| I2 | `inventory.on_hand = sum(ledger.on_hand_delta)` and same for `reserved`, per variant | single writer + `inventory_integrity` view empty |
| I3 | Ledger rows are never updated or deleted | trigger + revoked privileges |
| I4 | A given order moves a given variant at most once per `txn_type` | ledger unique key |
| I5 | Stock reserved for an order = sum of its `resolved` lines while `confirmed` | function logic + tests |
| I6 | A row never references another shop's row | composite FKs |

---

## 3. Concurrency design

### 3.1 Rules every stock function follows
1. **One RPC = one transaction.** The Next.js app never chains `select` then `update` across calls. [PROPOSED rule]
2. **Lock hierarchy, always in this order:** (a) the `orders` row, `FOR UPDATE`; (b) the `inventory` rows, `FOR UPDATE ORDER BY variant_id`. Same order everywhere = no deadlocks between confirm, cancel, complete and counter sales. Counter sales create a brand-new order row nobody else can see, then follow step (b).
3. **Read after lock.** Under the default READ COMMITTED isolation, `SELECT ... FOR UPDATE` returns the latest committed row once the lock is granted. The availability check must use the values returned by that locked select, never a value read earlier.
4. **Aggregate before locking.** Lines are grouped by `variant_id` (sum of `quantity`); the ledger replay guard allows one row per variant per type per order.
5. **Never hold a DB transaction across an AI call or any network call.** Parsing happens outside stock functions.
6. **`set local lock_timeout = '3s'`** at the top of each stock function (PROPOSED technical default). Map SQLSTATE `55P03` to retryable `BUSY` (503, `{ retryable: true }`), approved in principle under API-D10 (separate from product D10 email verification). Transaction rollback guarantees no partial stock writes. This is specification only; runtime mapping is unverified.
7. **Validation order:** existence/shop -> state -> version -> catalogue validity -> locks -> stock check -> writes.

### 3.2 Worked example: last unit, order vs counter sale (AC-11)
`on_hand = 1, reserved = 0`.

| Step | Tx A: confirm order (1 unit) | Tx B: counter sale (1 unit) |
|---|---|---|
| 1 | locks order row | creates counter order row |
| 2 | `SELECT inventory ... FOR UPDATE` (gets lock) | `SELECT inventory ... FOR UPDATE` (waits) |
| 3 | available = 1 >= 1, `reserved = 1`, ledger `reserve`, commit | still waiting |
| 4 | | lock granted, re-reads: `on_hand 1, reserved 1`, available = 0 |
| 5 | | raises `INSUFFICIENT_STOCK` (available 0), whole transaction rolls back, nothing written |

If B goes first, A fails instead. 10 parallel requests produce exactly one winner. If a bug skipped the check, `reserved <= on_hand` or `on_hand >= 0` would abort the transaction anyway.

---

## 4. Function contracts and pseudocode

Common to all: `SECURITY DEFINER`, `search_path = ''`, `shop := current_shop_id()` (raises `NO_SHOP`), `actor := auth.uid()`. Order lookups always include `shop_id = shop`; a missing or foreign order returns `NOT_FOUND` (existence of other shops' orders is never revealed). Business errors are raised as exceptions with a custom SQLSTATE and JSON in `DETAIL` (see API_SPECIFICATION.md).

### 4.1 `fn_confirm_order(order_id, expected_version, acknowledge_low_stock)`

```
lock order row
  not found                 -> NOT_FOUND
  idempotent/state replay after successful confirm -> stored result + duplicate flag
  status <> 'pending_approval' -> INVALID_STATE
  version <> expected       -> VERSION_CONFLICT
load lines where resolution in (resolved) and not removed
  any line whose variant is inactive / missing / other shop -> UNRESOLVED_ITEMS (line ids)
  zero resolved lines       -> UNRESOLVED_ITEMS (empty order)
split: required lines (condition = none), conditional lines (only_if_available)
lock inventory rows for all involved variants, ORDER BY variant_id
for each variant: need_required = sum(required qty); if available < need_required
    -> collect shortage {variant, requested, available}
any shortage                -> raise INSUFFICIENT_STOCK with all shortages  (nothing written)
for conditional lines in line_no order: if available_left >= qty keep, else
    set resolution = skipped_unavailable (not an error)          (approved optional conditional item, product D8)
evaluate each required line against current pre-reservation availability (`available <= threshold`) before any reservation write
  warnings exist and not acknowledge_low_stock -> LOW_STOCK_NOT_ACKNOWLEDGED (list; no writes)
re-read variant prices; write unit_price_paise snapshot to lines; recompute subtotal (Q3)
only after all validations and required low-stock acknowledgement pass:
for each variant: reserved += need; insert ledger 'reserve' (reserved_delta, *_after, actor)
order: status = confirmed, confirmed_at = now(), version += 1
return { order, reserved[], skipped[], low_stock_warnings[] }
```
At confirmation, snapshot catalogue price to each line. Under approved D21, an existing confirmed item retains that price through quantity edits and catalogue changes; a newly added item uses the catalogue price at add time; the owner may explicitly override an item price. Do not infer the price for replacing an existing variant. Every edit/override writes an immutable before/after audit event.

### 4.2 `fn_cancel_order(order_id, reason)`
```
lock order row
  status = 'cancelled'                    -> return as duplicate
  status in (draft, needs_clarification, pending_approval)
                                          -> status = cancelled, closed_at; no stock change
  status = 'confirmed'                    -> lock inventory rows ORDER BY variant_id;
                                             reserved -= need per variant (must be >= need, else raise INTEGRITY_ERROR);
                                             ledger 'release'; status = cancelled, closed_at
  else                                    -> INVALID_STATE
version += 1
```

### 4.3 `fn_complete_order(order_id)`
```
lock order row
  status = 'completed'  -> duplicate
  status <> 'confirmed' -> INVALID_STATE
lock inventory rows ORDER BY variant_id
for each variant: require on_hand >= need and reserved >= need (else INTEGRITY_ERROR, "should not occur")
on_hand -= need; reserved -= need; ledger 'complete_sale' (both deltas = -need)
status = completed, completed_at = now(), version += 1
```
Partial handover is not supported (PRD: cancel and create a new order).

### 4.4 `fn_create_counter_sale(items jsonb, idempotency_key)`
```
validate payload and owner shop; canonicalize validated request; compute versioned SHA-256
insert mutation_idempotency key (shop_id, 'counter_sale', idempotency_key) in same transaction
  on concurrent conflict: wait for first transaction; compare hash
  same hash -> return stored HTTP status/body plus meta.duplicate_request=true
  different hash -> DUPLICATE_REQUEST (409)
lock inventory rows ORDER BY variant_id; validate stock
any available < qty -> INSUFFICIENT_STOCK (whole transaction, including key record, rolls back)
on_hand -= qty; ledger 'counter_sale'; insert completed counter order/lines with actual sale price; persist stable response body; commit
```
The unique key serializes simultaneous same-key requests. A failed transaction leaves no idempotency record. The order itself does not duplicate the key; `mutation_idempotency` is the replay store.

### 4.5 Order authoring and confirmed-order edits
`fn_update_order_item`, `fn_add_order_item`, `fn_clarify_items`: owner-only functions lock the order row, require editable status (`draft`, `needs_clarification`, `pending_approval`, or `confirmed`), and compare `If-Match` under lock. For a confirmed order, lock all affected inventory rows in ascending variant ID, recheck availability, calculate net old/new reserved quantities, atomically adjust reservations and ledger, then update items/subtotal/version. Any failure rolls back every change. A stale version returns `VERSION_CONFLICT`; insufficient stock leaves the order unchanged. Approved D21 prices and audit events are in API_SPECIFICATION.md §4.1. The order edit event and every item/subtotal/version change commit in the same transaction; for confirmed edits, stock/reservation/ledger changes are included in that transaction. The version check, deterministic inventory locking and rollback behavior remain mandatory.

### 4.6 Counted inventory adjustments (MVP required; D36–D43)
- **Single or bulk adjust:** one owner-authorized RPC with one idempotency key and one or more `{ variant_id, counted_quantity, reason: { kind, code? , text? } }` rows. Each reason is mandatory, predefined or custom. Lock inventory in ascending variant order. Compute `difference = counted_quantity - on_hand`; require count >= reserved and >= 0; append one `stock_adjustment` row with reason and resulting on_hand. Preserve reserved. Candidate predefined codes remain OPEN — USER APPROVAL REQUIRED.
- **Atomicity:** all input lines validate and commit together. Any invalid line, missing/inactive/foreign variant, reserved conflict, or write failure aborts the entire batch; no inventory or ledger row from the batch remains. Replays with the same batch key and payload return the original complete result; key reuse with a changed payload returns `DUPLICATE_REQUEST` (409).
- **Reasons and retention:** reason kind/code/custom-text are stored explicitly in ledger; custom text must be non-blank (proposed max 120 Unicode chars). Candidate codes are proposed in DECISION_LOG and require approval. Preserve adjustment and ledger history indefinitely (D37).
- **Reversal:** proposed route `POST /api/inventory/adjustments/:adjustmentId/reverse`; append opposite rows linked to original ledger IDs, never update/delete original. Proposed full-batch one-time operation; already reversed/reversal source rejected; any stock conflict rolls back all rows. Full-batch/one-time behavior requires user approval.
- **No-op replay:** when every count equals current `on_hand`, write no zero-delta ledger rows but persist fingerprint and complete result in `mutation_idempotency`. Same payload replays with `meta.duplicate_request=true`; changed payload returns `DUPLICATE_REQUEST`.
- **Reconciliation commit:** lock session and inventory rows ordered; re-check `counted >= reserved` for every line else `RECONCILIATION_CONFLICT` (with `details.variants` and `details.affected_orders`); set `on_hand = counted`, ledger `reconciliation` (skip zero deltas), update both verification timestamps and `shops.last_reconciled_at`. Reservations are never altered silently.
- **Verify:** sets `last_stock_verified_at` only; no ledger row (no quantity change).

---

## 5. Network failures and retries

All Adaption call attempts, validation and retry must fit within the 15-second total processing budget (AD-3).

The PRD requires internet (no offline queue). "Handling" failures therefore means: **no partial writes, safe retries, and the user is told the truth** [Q5].

### 5.1 Client protocol
1. Generate a UUID `idempotency_key` when the user starts a stock-changing action (opening the confirm dialog, starting a counter-sale form). Keep it for every retry of that same action; create a new one only for a new action.
2. Disable the button after the first click; show loading; never auto-retry silently on an unknown outcome.
3. On timeout or network error the outcome is **unknown**. Re-fetch the order (or the counter sale by key) first, then offer "Retry".
4. A retry reuses the same key and is safe by design (Section 5.2).

### 5.2 Failure matrix

| Failure | Database result | What the user sees / does |
|---|---|---|
| Phone offline before sending | Nothing sent | "No connection" banner; nothing queued; action not recorded |
| Request never reaches DB (Vercel or Supabase error before the call) | No transaction | 5xx; retry with the same key |
| DB commits, response lost | State changed | Retry returns the stored result with `meta.duplicate_request = true`; stock moves once |
| Vercel function times out during the RPC | Transaction may commit or roll back | Unknown outcome: re-fetch, then retry if still unchanged |
| Double click or two tabs | Second call hits the order lock or state guard | Duplicate result, or `INVALID_STATE` / `INSUFFICIENT_STOCK` |
| Two devices, last unit | Locks serialise | Loser gets `INSUFFICIENT_STOCK` with current available |
| Lock wait too long | `55P03` | 503 `BUSY`, retry |
| AI provider down | No stock effect | Manual order builder |
| Customer message arrives while shop has no signal | Nothing recorded | Operator pastes it later; if stock was sold meanwhile see Section 6 |

### 5.3 How idempotency is achieved (AD-1)
| Action | Mechanism |
|---|---|
| confirm / cancel / complete | State guard under the order lock: repeat on an already-final state returns the stored result |
| counter sale | `mutation_idempotency` scoped to `(shop_id, operation, key)` plus same-key payload comparison (AD-1) |
| adjust | same record, one complete batch result; ledger protects actual effects but is not the replay store |
| reconciliation | session status `committed`; no full fingerprint behavior approved |

Approved AD-1 limitation: confirm/cancel/complete use **state-guarded replay**, not full key/payload mismatch tracking. A retry in the matching successful state returns the same semantic result and `meta.duplicate_request = true` before version validation; unrelated invalid state returns `INVALID_STATE`. Full mismatch detection is required only for counter sales and adjustments. Proposed fingerprint/table details are in `DATABASE_SCHEMA.md` §3.13 and are not implementation evidence.

### 5.4 Confirmed-order edit rules

D21 pricing and audit-history rules are approved. Existing item prices survive quantity and catalogue changes; newly added items use current catalogue price at add time; the owner may override price. Every order-item edit and override appends before/after audit data. Lock order, check version, then lock affected inventory by ascending variant ID. Compute net reservation deltas, validate positive deltas against availability, and apply reservations/ledger, item/subtotal/version updates, and audit rows in one transaction. Any conflict rolls back all changes. `VERSION_CONFLICT` returns current version; shortage returns `INSUFFICIENT_STOCK`.

---

## 6. Counter sales that are never recorded (shops that do not bill)

The database cannot see a sale nobody records. A shop that sells 3 units over the counter without entering anything leaves `on_hand` too high ("phantom stock"); the app may then confirm an online order for goods already gone.

What the design does about it, honestly:

| Control | Priority | Effect |
|---|---|---|
| Counter sale = variant + quantity + one tap, no customer, no bill, no price entry | P0 | lowest possible friction, so recording is realistic |
| Labels say "System stock (recorded)" | P0 | no false promise of physical accuracy |
| `last_stock_verified_at` shown per variant | P0 | operator sees how old the last count is |
| Low-stock acknowledgement ("I have checked the shelf") before Confirm | P0 | forces a physical check exactly when risk is highest |
| Complete / Cancel on a confirmed order | P0 | the operator discovers a missing item at handover and cancels, releasing the reservation |
| Single/bulk actual-count adjustment, mandatory predefined/custom reason, reversal | MVP required | corrects drift, calculates the delta, and preserves the audit trail |

### 6.1 Public and imported orders
- A public catalogue checkout creates a shop-scoped pending order only. It performs no reservation; the owner uses the same confirm function as a message-import order.
- Before checkout, the public order path revalidates current catalogue prices and stock against trusted server data; client cart prices/availability are advisory and never authoritative. It snapshots the configured delivery fee (pickup zero). A stock conflict creates no order or inventory/ledger mutation.
- Public cart can contain multiple products/variants and persists across refresh/browser restart until placement/clear; the storage mechanism is not selected. Cart persistence never grants stock reservation or price validity. Reorder uses current catalogue prices and availability, identifies unavailable items, and creates a separate Pending order.
- Owner confirmation retains existing transactional locks, version checks and availability revalidation before reservation. No customer label or presentation status can bypass the existing state machine or reserve stock.
- Exact stock counts are not public. The approved storefront requirement also caps customer quantity to available stock; the interface mechanism reconciling those rules remains OPEN — USER DECISION REQUIRED. Do not disclose numeric inventory to resolve it implicitly.
- CSV/Excel catalogue/inventory import is not a stock sale or reservation. Preview is read-only; after explicit owner confirmation, all valid rows commit in one transaction or none do. Any failure rolls back all rows.
| Reconciliation (count -> preview -> resolve reserved conflicts -> commit) | P1 | resets truth; a count below `reserved` is blocked until orders are resolved |
| Confidence badges (verified / stale / unverified) | P1 | visual drift warning |

Reserved stock wins over a later counter sale (PRD 12.3): if the shopkeeper already sold a reserved unit physically, they must record it as a sale after cancelling the reservation, or the counter entry is refused. This is by design.

---

## 7. Audit trail

Every stock change has: who (`actor_id`), when, what (`txn_type`, deltas), what it became (`*_after`), and why/which document (`ref_type`, `ref_id`, `reason`). Adjustment history preserves the original entry; reversal appends an opposite entry. Order status changes are visible through `orders` timestamps and `version`; a separate order-event log is not in the PRD and not proposed.

Questions the ledger answers (illustrative):
- "Why is this variant at 7?" -> ledger rows for the variant ordered by `id`; the last row's `on_hand_after` must equal `inventory.on_hand`.
- "What did order X do to stock?" -> ledger where `ref_id = X`.
- "Has anything drifted?" -> `select * from inventory_integrity` must return zero rows.

`inventory_integrity` aggregates the whole ledger; fine for a demo, replace with an incremental check if volumes grow.

---

## 8. Test checklist (maps to PRD acceptance criteria)

| Test | AC |
|---|---|
| Confirm reserves all required lines or none; one `reserve` ledger row per variant | AC-7, AC-9 |
| Cancel confirmed restores `reserved`; cancel pre-confirm changes nothing; complete reduces both | AC-8 |
| 10 parallel confirm / counter-sale requests on 1 unit -> exactly 1 success | AC-11 |
| Same-variant two lines aggregated; ledger unique key never violated by a normal flow | AC-11 |
| Repeat confirm/cancel/complete/counter-sale with same key/state -> stock moves once | AC-13 |
| `inventory_integrity` empty after every test | AC-14 |
| Edit vs confirm race on one order (version / lock) | PRD 13 |
| Conditional line: skipped when short, order still confirms | AC-5 |
| Variant deactivated between draft and confirm -> `UNRESOLVED_ITEMS` | PRD 13 |
| Lock timeout path returns `BUSY` and leaves no partial writes | API-D10 contract |
| `55P03` maps to retryable 503 `BUSY`; lock timeout leaves no partial writes | API-D10 contract; runtime behavior still requires tests |
| Public order submission leaves stock unchanged until owner confirm | D44 |
| CSV/Excel import invalid row or commit failure leaves no rows changed | Approved import requirement |
| Zero-delta adjustment replay returns stored original result without ledger rows | AD-1 + counted adjustment idempotency |

---

## 9. Known limits (accepted for the MVP)
- Recorded stock only (Section 6).
- No offline queue or partial handover. D21 permits confirmed-order edits; see Section 3.8.
- No reservation expiry (D4).
- Concurrency proven by tests on Postgres row locks, not by simulated multi-region load.
