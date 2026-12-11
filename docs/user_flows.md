# OrderPilot — User Flows & Journeys (v0.2)

## 1. Sign-In & Shop Access (`/login` → `/orders`)
1. Shop member opens the app and signs in with email and password on `/login`.
2. The server checks the authenticated user's shop membership (`shop_members`) and opens `/orders`.
3. If the account has no shop membership, the UI displays a clear message asking the user to contact their shop setup admin, with a `Sign Out` button.

---

## 2. Journey J1: Customer Message Order (P0)

### Step 1: Paste & Parse (`/orders/new`)
1. Shopkeeper/operator opens `/orders/new`, optionally enters a `Customer Label` (e.g., `"Sharma Ji"`), and pastes a Hindi, Hinglish, or English message (up to 1,000 characters).
2. User taps **Parse Message** (`POST /api/orders/parse`).
3. The server redacts phone numbers before sending text to AI, validates the extracted JSON, matches items deterministically against active shop variants/aliases, and creates the order.
4. User is taken to `/orders/[id]`:
   * If lines need choices or missing quantities, status is `needs_clarification`.
   * If all required lines are resolved, status is `pending_approval`.
   * If AI extraction fails (`EXTRACTION_FAILED`), the order opens as `draft` with a plain message explaining automatic reading failed so the user can add items manually.

### Step 2: Clarify, Edit & Review (`/orders/[id]`)
While the order is in `draft`, `needs_clarification`, or `pending_approval`:
* **Ambiguous lines (`ambiguous`):** Shows database-generated options (variant label, price, and recorded availability) plus a **Copy Question** helper so the shopkeeper can ask the customer.
  * *P0:* User selects a variant option (or enters a valid quantity when quantity was missing/unclear) and submits (`POST /api/orders/:id/clarify`).
  * *P1:* User can paste the customer's reply text (`reply_text`) to match one of the existing option IDs.
* **Not found lines (`not_found`):** User can pick an active item from the shop catalogue (`PATCH /api/orders/:id/items/:itemId`) or remove the line. No automatic substitution happens.
* **Conditional lines (`only_if_available`):**
  * Included if resolved and enough stock is available.
  * Marked **Skipped: not available** (`skipped_unavailable`) if out of stock or short; this never blocks order confirmation.
* **Manual items:** User can tap **+ Add Item** (`POST /api/orders/:id/items`) or edit/remove editable lines (`PATCH /api/orders/:id/items/:itemId`).

### Step 3: Confirm & Reserve Stock
1. Once all required lines are resolved (`pending_approval`), the shopkeeper reviews line quantities, prices, subtotal, and live `System stock (recorded)`.
2. If a required item is low on stock, the shopkeeper checks **"I have checked the shelf"**.
3. User taps **Confirm Order** -> confirms in dialog -> `POST /api/orders/:id/confirm` with `idempotency_key`.
4. Stock is **reserved** (`reserved += qty`), prices are snapshotted onto lines, and order status becomes `confirmed`.
5. If a required item does not have enough stock (`INSUFFICIENT_STOCK`), nothing is reserved and the shopkeeper can lower the quantity, remove the item, or reject the order.

### Step 4: Complete, Cancel, or Reject
* **Complete (`confirmed` → `completed`):** When items are handed over, user taps **Complete Order** -> confirms -> `POST /api/orders/:id/complete` (`on_hand -= qty`, `reserved -= qty`).
* **Cancel (`draft`/`needs_clarification`/`pending_approval`/`confirmed` → `cancelled`):** User taps **Cancel Order** (optional reason) -> confirms -> `POST /api/orders/:id/cancel`. If already `confirmed`, reserved stock is released (`reserved -= qty`).
* **Reject (`draft`/`needs_clarification`/`pending_approval` → `rejected`):** User taps **Reject Order** (optional reason) -> `POST /api/orders/:id/reject` (no stock was reserved).

*(Once `confirmed`, line items cannot be edited directly; to change quantities, the shopkeeper cancels the confirmed order and creates a new order.)*

---

## 3. Journey J2: Manual Counter Sale (P0)
1. Shopkeeper opens `/counter-sale`.
2. Searches products/aliases and selects an active variant (seeing live `System stock (recorded)` available count and price).
3. Enters quantity: whole packs (`1`, `2`, ...) for `packaged` items, or weight/volume/count (`kg`, `l`, `pc`, including decimals) for `loose` items.
4. Reviews items and total, taps **Record Counter Sale** -> confirms -> `POST /api/counter-sales` with `idempotency_key`.
5. `on_hand` is deducted immediately and a `completed` counter order is recorded. If stock is insufficient (`INSUFFICIENT_STOCK`), the sale is refused with clear shortage details.

---

## 4. Journey J3: Voice Counter Sale (P1)
1. On `/counter-sale`, user taps **Speak Sale** (when browser speech recognition is supported).
2. Spoken text appears in an editable transcript box; user can edit any word before tapping **Parse Voice** (`POST /api/counter-sales/parse`).
3. User reviews parsed/clarified items in the counter sale list and taps **Record Counter Sale** (`POST /api/counter-sales`) to deduct stock. Manual counter sale remains available if voice is unsupported.

---

## 5. Journey J4: Stock Adjustment (P1)
1. Shopkeeper opens `/inventory/adjust`, picks a variant, and sees current `on_hand`, `reserved`, and `available`.
2. Chooses **Add / Remove (`delta`)** or **Set Stock (`set`)**, enters a value and a required **Reason**, and submits `POST /api/inventory/adjust` with `idempotency_key`.
3. Changes that would drop stock below `0` or below currently `reserved` stock (`RESERVED_CONFLICT`) are blocked.

---

## 6. Journey J5: Stock Reconciliation (P1)
1. Shopkeeper opens `/inventory/reconcile` and enters physical counts for variants being checked.
2. Taps **Check Counts** (`POST /api/reconciliations`) to preview differences (`counted - on_hand`) and check if any count is lower than `reserved` stock.
3. If a conflict exists (`counted < reserved`), the UI lists the affected `confirmed` orders with links to `/orders/[id]` so the shopkeeper can cancel or handle them first.
4. Once no count is below `reserved`, user taps **Save Reconciliation** (`POST /api/reconciliations/:id/commit`) with `idempotency_key` to update `on_hand` and verification timestamps.