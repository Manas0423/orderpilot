# OrderPilot — User Flows & Journeys (v0.3)

Scope includes approved D1–D44. Public customer routes are separate from the owner dashboard; orders from either channel remain unreserved until owner confirmation.

## 1. Sign-In & Shop Access (`/login` → `/orders`)
1. A shop owner registers with email/password, verifies the email before dashboard access, and receives a newly created empty shop; sign-in and password recovery by email link or OTP are supported (D1, D10–D13).
2. The server checks the authenticated user's shop membership via `GET /api/me`; it returns email, shop name and `last_reconciled_at`, then opens `/orders`. No membership returns `NO_SHOP` (403) and the no-shop screen.
3. If the account has no shop membership, the UI displays a no-shop state; public sign-up provisions the user's own shop securely after email verification (D1, D10).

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
3. User taps **Confirm Order** -> confirms in dialog -> `POST /api/orders/:id/confirm` with the reviewed `version` and `idempotency_key`.
4. Stock is **reserved** (`reserved += qty`), prices are snapshotted onto lines, and order status becomes `confirmed`.
5. If a required item does not have enough stock (`INSUFFICIENT_STOCK`), nothing is reserved and the shopkeeper can lower the quantity, remove the item, or reject the order.

### Step 4: Complete, Cancel, or Reject
* **Complete (`confirmed` → `completed`):** When items are handed over, user taps **Complete Order** -> confirms -> `POST /api/orders/:id/complete` (`on_hand -= qty`, `reserved -= qty`).
* **Cancel (`draft`/`needs_clarification`/`pending_approval`/`confirmed` → `cancelled`):** User taps **Cancel Order** (optional reason) -> confirms -> `POST /api/orders/:id/cancel`. If already `confirmed`, reserved stock is released (`reserved -= qty`).
* **Reject (`draft`/`needs_clarification`/`pending_approval` → `rejected`):** User taps **Reject Order** (optional reason) -> `POST /api/orders/:id/reject` (no stock was reserved).

For a confirmed order, existing items retain their original unit price through quantity edits and catalogue price changes. Newly added items use the current catalogue price at add time. The owner may explicitly override an item price. Every edit and override records immutable before/after values with actor, time and version in the same transaction as stock/reservation updates. The system checks `If-Match`, locks inventory deterministically and rechecks availability; any failure leaves order, stock, ledger and audit history unchanged. Do not infer the price when replacing an existing variant. Completed, cancelled and rejected orders are not editable.

## 2A. Journey J1b: Public Customer Order (P0, D44)
1. Customer opens a shop-specific storefront. The shop name, logo and colours brand the storefront; the design combines restrained khata-paper cues with highlighted product cards and keeps readability first. Catalogue browsing is public.
2. If not already signed in, customer enters name and mobile and verifies the mobile by OTP. The verified session remains usable until logout or secure expiry, without OTP on every shop-link visit. No guest checkout.
3. Catalogue uses one card per product with a variant/size selector. Out-of-stock variants are clearly labelled and Add is disabled; no Notify Me and no exact stock count is shown. The quantity control must not permit a quantity above available stock; checkout enforces the limit server-side and the owner confirmation rechecks it. If availability changed, submission fails without creating an order.
4. Customer selects pickup or home delivery if the shop has enabled that option. Pickup has no delivery charge. For delivery, show the owner-configured fee before submission; collect full address and a map pin. If location permission is denied, the customer can manually choose/adjust the pin. No particular map provider is required.
5. Customer pays the shopkeeper at pickup/delivery; the storefront offers no online collection. Owner records only full payment using Cash, UPI, Card or Other (D23/D24).
6. Submit creates a `pending_approval` order shown as **Pending** to the customer and owner. No stock is reserved until owner confirmation, which uses existing stock validation, version checks, reservation and audit. Customer may cancel only while Pending; after confirmation only the shopkeeper may cancel under D20. No backend status is added.
7. Customer uses in-app tracking as the source of truth and can view complete order history indefinitely. Shopkeeper may send manual WhatsApp updates. Automatic WhatsApp Business API messages remain future scope.
8. My Orders offers **Reorder**. Use current catalogue prices and availability; identify unavailable products and never silently add them. Continue to checkout as a new independent Pending order.
9. Storefront includes ordinary shop-specific **WhatsApp** and **Call** links. These are links, not Business API integration.

Customer account exposes exactly My Orders, Saved Addresses, My Profile, Help & Support and Logout. Reviews/ratings are excluded from MVP and may be considered in future. Approved customer labels are Pending, Confirmed, Preparing, Ready for Pickup, Out for Delivery, Completed and Cancelled; mapping intermediate labels to existing backend states remains an OPEN technical decision and adds no state. Slug lifecycle, duplicate-submit UX, privacy notice/non-order-history data handling and public abuse controls/provider remain OPEN — USER APPROVAL REQUIRED. The storefront availability quantity ceiling and the no-exact-stock rule conflict; resolve this as OPEN — USER DECISION REQUIRED; see `API_SPECIFICATION.md` §4.9.

---

## 3. Journey J2: Manual Counter Sale (P0)
1. Shopkeeper opens `/counter-sale`.
2. Searches products/aliases and selects an active variant (seeing live `System stock (recorded)` available count and price).
3. Enters quantity: whole packs (`1`, `2`, ...) for `packaged` items, or weight/volume/count (`kg`, `l`, `pc`, including decimals) for `loose` items.
4. Reviews items and total, taps **Record Counter Sale** -> confirms -> `POST /api/counter-sales` with `idempotency_key`. A same-key replay with changed sale details is rejected as `DUPLICATE_REQUEST`; the operator starts a new action with a new key.
5. `on_hand` is deducted immediately and a `completed` counter order is recorded. If stock is insufficient (`INSUFFICIENT_STOCK`), the sale is refused with clear shortage details.
6. Owner may override the price on an individual counter-sale line; the sale-specific price is stored in paise and the catalogue price is unchanged (D2–D3).

---

## 4. Journey J3: Voice Counter Sale (P1)
1. On `/counter-sale`, user taps **Speak Sale** (when browser speech recognition is supported).
2. Spoken text appears in an editable transcript box; user can edit any word before tapping **Parse Voice** (`POST /api/counter-sales/parse`).
3. User reviews parsed/clarified items in the counter sale list and taps **Record Counter Sale** (`POST /api/counter-sales`) to deduct stock. Manual counter sale remains available if voice is unsupported.

---

## 5. Journey J4: Inventory Adjustment (required MVP (sequenced after P0))
1. The owner opens `/inventory/adjust`, selects one or more variants, and sees current `on_hand` and `reserved`.
2. Enters the actual counted quantity for every selected variant; OrderPilot calculates the difference. For each item the owner selects a predefined reason or enters a custom reason; reason is mandatory.
3. The owner submits one `POST /api/inventory/adjust` request with one idempotency key. All lines commit together or none do. A count below `reserved` is blocked with affected-order details; negative stock cannot be overridden. Same-payload retry replays the whole result; changed-payload key reuse returns `DUPLICATE_REQUEST`.
4. To reverse an incorrect adjustment, the owner submits the source adjustment identifier to the proposed reverse action. It appends linked opposite entries; the original remains unchanged. Proposed full-batch, one-time reversal is OPEN — USER APPROVAL REQUIRED. Reason encoding/list is documented as proposed in DECISION_LOG.md.

---

## 6. Journey J5: Stock Reconciliation (P1)
1. Shopkeeper opens `/inventory/reconcile` and enters physical counts for variants being checked.
2. Taps **Check Counts** (`POST /api/reconciliations`) to preview differences (`counted - on_hand`) and check if any count is lower than `reserved` stock.
3. If a conflict exists (`counted < reserved`), the UI lists the affected `confirmed` orders with links to `/orders/[id]` so the shopkeeper can cancel or handle them first.
4. Once no count is below `reserved`, user taps **Save Reconciliation** (`POST /api/reconciliations/:id/commit`) with `idempotency_key` to update `on_hand` and verification timestamps.

## 7. Journey J6: CSV/Excel Catalogue and Inventory Import (P0, required)
1. Owner downloads a CSV or Excel template from `/catalogue/import`.
2. Owner uploads a filled template. System validates it and shows a preview with invalid and duplicate rows highlighted; preview causes no catalogue or inventory writes.
3. Owner reviews the preview and explicitly confirms. One transaction commits the full import or none. Any invalid row or commit failure results in no partial import.
4. Template columns, supported XLSX variants and duplicate resolution remain open contract details; rows must not be silently ignored.

## 8. Journey J7: Customer records, payments and receipts (D22–D33)
- Both name and phone are required to save a shop customer; owner-created counter/walk-in orders may remain guests under D25/D26. Storefront orders require an OTP-verified customer. Phone is unique within a shop; owners can search by name/phone, archive and restore shop customer records.
- Record full payment manually as Cash, UPI, Card or Other. Partial payments, outstanding balances and customer credit are excluded by the latest D23 decision; no gateway is involved.
- Provide on-screen and downloadable PDF receipts with shop name, human-readable order number, items, quantities, prices and payment status. Native sharing is supported where available; the receipt is not a GST invoice.
