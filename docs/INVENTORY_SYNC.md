# OrderPilot - INVENTORY_SYNC.md

**Status:** design. Pseudocode below is **not** final SQL. Baseline: PRD v0.2 Sections 8.6-8.9, 10.3-10.4, 12. `[PROPOSED]` = needs your approval (see DATABASE_SCHEMA.md Section 9). `[Q#]` = open question.

---

## 1. Model

```
available = on_hand - reserved          (never stored)
on_hand   = recorded units on the shelf
reserved  = units promised to confirmed, not yet completed online orders
```

| Event | on_hand | reserved | Ledger `txn_type` |
|---|---|---|---|
| Order confirmed | 0 | +qty | `reserve` |
| Confirmed order cancelled | 0 | -qty | `release` |
| Confirmed order completed | -qty | -qty | `complete_sale` |
| Counter sale recorded | -qty | 0 | `counter_sale` |
| Stock adjustment (P1) | +/-N | 0 | `stock_adjustment` |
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
  confirmed --> completed: CONSUME
  confirmed --> cancelled: RELEASE
  draft --> rejected
  needs_clarification --> rejected
  pending_approval --> rejected
  draft --> cancelled
  needs_clarification --> cancelled
  pending_approval --> cancelled
```
`rejected`, `cancelled`, `completed` are terminal. Anything else = `INVALID_STATE`.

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
6. **`set local lock_timeout`** (e.g. 3 s) at the top of each function. A timeout raises SQLSTATE `55P03`, mapped to retryable `BUSY` (503). [PROPOSED]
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
  status = 'confirmed'      -> return stored result, flag duplicate        (idempotent)
  status <> 'pending_approval' -> INVALID_STATE
  version <> expected       -> VERSION_CONFLICT                            [PROPOSED D6]
load lines where resolution in (resolved) and not removed
  any line whose variant is inactive / missing / other shop -> UNRESOLVED_ITEMS (line ids)
  zero resolved lines       -> UNRESOLVED_ITEMS (empty order)
split: required lines (condition = none), conditional lines (only_if_available)
lock inventory rows for all involved variants, ORDER BY variant_id
for each variant: need_required = sum(required qty); if available < need_required
    -> collect shortage {variant, requested, available}
any shortage                -> raise INSUFFICIENT_STOCK with all shortages  (nothing written)
for conditional lines in line_no order: if available_left >= qty keep, else
    set resolution = skipped_unavailable (not an error)          [PROPOSED D11]
compute low-stock lines (Q2 default: available - qty <= threshold)
  warnings exist and not acknowledge_low_stock -> LOW_STOCK_NOT_ACKNOWLEDGED (list)
re-read variant prices; write unit_price_paise snapshot to lines; recompute subtotal (Q3)
for each variant: reserved += need; insert ledger 'reserve' (reserved_delta, *_after, actor)
order: status = confirmed, confirmed_at = now(), version += 1
return { order, reserved[], skipped[], low_stock_warnings[] }
```
Prices are snapshotted here so later catalogue price changes never alter a confirmed order.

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
validate: 1..50 items, quantity > 0, packaged variants integer, variants active & in shop
aggregate by variant
insert order (channel = counter, status = completed, idempotency_key, created_by)
   on conflict (shop_id, idempotency_key) do nothing
   no row inserted -> load existing order + items, return duplicate flag   (retry of same action)
lock inventory rows ORDER BY variant_id
any available < qty -> INSUFFICIENT_STOCK with shortages (rolls back, incl. the order insert)
on_hand -= qty; ledger 'counter_sale'; insert order_items with price snapshot; subtotal; completed_at
```
A concurrent duplicate (same key, first not yet committed) blocks on the unique index, then takes the "already exists" path.

### 4.5 Order authoring functions (no stock)
`fn_update_order_item`, `fn_add_order_item`, `fn_clarify_items`: lock the order row, require editable status (`draft`, `needs_clarification`, `pending_approval`), compare `version`, validate the variant (active, same shop, and for `clarify` a member of the line's `candidate_variant_ids`), validate quantity for the variant's `stock_unit` (integer for packs), recompute order status and subtotal, `version += 1`. Because they take the same order lock as confirm, an edit and a confirm can never interleave.

### 4.6 P1 summaries
- **Adjust:** lock inventory row; `delta` or `set` mode; new on_hand must be `>= reserved` and `>= 0` else `RESERVED_CONFLICT`; reason required; ledger `stock_adjustment` with `ref_id = idempotency_key`.
- **Reconciliation commit:** lock session and inventory rows ordered; re-check `counted >= reserved` for every line else `RECONCILIATION_CONFLICT` (with affected confirmed orders); set `on_hand = counted`, ledger `reconciliation` (skip zero deltas), update both verification timestamps and `shops.last_reconciled_at`. Reservations are never altered silently.
- **Verify:** sets `last_stock_verified_at` only; no ledger row (no quantity change).

---

## 5. Network failures and retries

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

### 5.3 How idempotency is achieved (PRD design, kept)
| Action | Mechanism |
|---|---|
| confirm / cancel / complete | State guard under the order lock: repeat on an already-final state returns the stored result |
| counter sale | `unique (shop_id, idempotency_key)` on orders |
| adjust (P1) | key becomes ledger `ref_id`; ledger unique key blocks a second effect |
| commit reconciliation (P1) | session status `committed` |

Limitation to accept for the MVP [Q-D]: confirm/cancel/complete are idempotent by **state**, not by key. A repeated `confirm` after the order has since moved to `completed` returns `INVALID_STATE`, not "duplicate". A separate `idempotency_keys` table storing responses would remove this ambiguity; it is not in the PRD and I recommend skipping it for 48 hours.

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
| Stock adjustment with mandatory reason | P1 | corrects drift and records why |
| Reconciliation (count -> preview -> resolve reserved conflicts -> commit) | P1 | resets truth; a count below `reserved` is blocked until orders are resolved |
| Confidence badges (verified / stale / unverified) | P1 | visual drift warning |

Reserved stock wins over a later counter sale (PRD 12.3): if the shopkeeper already sold a reserved unit physically, they must record it as a sale after cancelling the reservation, or the counter entry is refused. This is by design.

---

## 7. Audit trail

Every stock change has: who (`actor_id`), when, what (`txn_type`, deltas), what it became (`*_after`), and why/which document (`ref_type`, `ref_id`, `reason`). Order status changes are visible through `orders` timestamps and `version`; a separate order-event log is not in the PRD and not proposed.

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
| Lock timeout path returns `BUSY` and leaves no partial writes | [PROPOSED] |

---

## 9. Known limits (accepted for the MVP)
- Recorded stock only (Section 6).
- No offline queue, no partial handover, no editing after confirm.
- No reservation expiry [Q7].
- Concurrency proven by tests on Postgres row locks, not by simulated multi-region load.
