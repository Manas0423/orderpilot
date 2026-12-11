# OrderPilot — Dashboard & Screen Design (v0.2)

## 1. Operational Dashboard Overview
OrderPilot focuses on daily shop operations rather than heavy forecasting charts (advanced analytics are out of scope in the MVP). Across `/orders` and `/inventory`, shopkeepers see live operational counts and clear status queues:

* **Clarification Needed (`needs_clarification`):** Orders waiting for variant choice, unit/pack clarification, or quantity.
* **Ready to Confirm (`pending_approval`):** Orders with all required items resolved and ready to reserve stock.
* **Reserved Orders (`confirmed`):** Orders holding reserved stock waiting for handover completion or cancellation.
* **Low Stock Items:** Variants where `available <= coalesce(low_stock_threshold, shops.default_low_stock)`.

---

## 2. Screen Layouts by Route

### `/login` — Sign In
* Centered single-column sign-in card with shop name/branding, email field, password field, and **Sign In** button.
* Shows a clear plain-language message if email/password is wrong or connection fails.

### `/orders` — Orders List & Status Tabs
* **Top Summary Strip:** 4 clickable status/alert cards (`Needs Clarification`, `Ready to Confirm`, `Reserved`, `Low Stock`) that filter `/orders` or open `/inventory?low_stock=true`.
* **Status Filter Tabs:** `Needs Clarification`, `Pending Approval`, `Confirmed`, `Completed`, `Cancelled`, `Rejected`, `Draft` (or `All`).
* **Order Cards / Rows:** Shows customer label (if given), channel (`Customer Message` or `Counter Sale`), status badge, item count, subtotal (`₹`), timestamp, and link to `/orders/[id]`.

### `/orders/new` — New Order (Paste Message)
* Single-column form (`max-w-2xl`):
  * Optional `Customer Label` input.
  * Message text area (`1–1,000` characters) with character counter and note that phone numbers are removed before AI reads the message.
  * Primary **Parse Message** button.

### `/orders/[id]` — Order Detail & Review
* **Message & Order Summary Panel:** Shows redacted message tagged **AI-read** (when from a customer message), current order status, customer label, subtotal, and lifecycle buttons (`Confirm Order`, `Complete Order`, `Cancel Order`, `Reject Order`).
* **Line Items List:** Each item card displays:
  * Original phrase / **AI-read** tag (when extracted by AI).
  * Status pill (`Resolved`, `Needs Clarification`, `Not Found`, `Skipped: Not Available`).
  * Database price, line amount, and live `System stock (recorded)` availability.
  * Interactive clarification options (DB variants with price & stock) or manual product picker / remove action when editable.
  * Low-stock warning + **"I have checked the shelf"** checkbox when a required item is at or below threshold.

### `/counter-sale` — Counter Sale
* **Product & Variant Picker:** Search box (`?q=` via `/api/catalogue`) and tap-friendly variant buttons showing price and `System stock (recorded)` available quantity. (P1 adds optional voice transcript + **Parse Voice** button when supported by the browser.)
* **Sale Items & Checkout Panel:** Selected items, quantity steppers/inputs, total amount, and **Record Counter Sale** button.

### `/inventory` — Inventory & Verification Status
* **Honesty Banner:** Explicitly states **"System stock (recorded)"** and explains that unrecorded counter sales can cause physical stock to differ.
* **Search & Low-Stock Filter:** Search input and `Low Stock Only` filter (`GET /api/inventory?q=&low_stock=true`).
* **Variant Stock Rows/Cards:** Shows product name, Hindi name (when present), variant label, `available`, `on_hand`, `reserved`, `last_stock_verified_at` (or `"Never"`), P1 confidence badge (`Verified` / `Stale` / `Unverified`), and P1 `Mark Verified` trigger.
* **P1 Navigation Actions:** Links to `/inventory/adjust` and `/inventory/reconcile`.

### `/inventory/adjust` (P1) & `/inventory/reconcile` (P1)
* `/inventory/adjust`: Variant selector, `Add / Remove` or `Set Exact` mode, quantity input, required `Reason` input, and **Save Adjustment** button.
* `/inventory/reconcile`: Physical count inputs per variant, **Preview Counts** button showing differences and any order conflicts with links to `/orders/[id]`, and **Commit Reconciliation** button.

### `/catalogue` — Catalogue Reference
* Read-only list of active shop products, variants (`packaged` pack size or `loose` stock unit), prices, and aliases from `GET /api/catalogue`.

---

## 3. Empty States & Error States (Shopkeeper-Friendly)

| Situation | What the Shopkeeper Sees | Next Step |
| :--- | :--- | :--- |
| **No orders in tab** | *"No orders found in this list yet."* | Tap **New Order** (`/orders/new`) or switch tabs. |
| **No matching stock/items** | *"No matching items found for your search."* | Clear search text or turn off the low-stock filter. |
| **No internet connection** | Top banner: *"No internet connection. Changes cannot be saved right now, and unsaved changes are not stored offline."* | Check internet connection; mutating buttons stay disabled until back online. |
| **AI reading failed (`EXTRACTION_FAILED`)** | *"We could not read the message automatically. Please add the customer's items by hand below."* | Add items manually on `/orders/[id]` or tap **Retry Parse** on a new order. |
| **Not enough stock (`INSUFFICIENT_STOCK`)** | *"Not enough recorded stock to confirm this order."* Lists each short item with requested vs. available quantity. | Reduce item quantity, remove the short item, or reject the order. |
| **Low stock not ticked (`LOW_STOCK_NOT_ACKNOWLEDGED`)** | *"Please tick 'I have checked the shelf' for low-stock items before confirming."* | Check the shelf-check box and tap **Confirm Order** again. |
| **Unresolved items (`UNRESOLVED_ITEMS`)** | *"Some required items still need a choice or quantity before confirming."* | Pick an option or enter a quantity on the highlighted items. |
| **Order changed by another user (`VERSION_CONFLICT`)** | *"This order was updated just now. Loading the latest details..."* | Screen refreshes automatically so you see current items and prices. |
| **Wrong action for order status (`INVALID_STATE`)** | *"This action cannot be done because the order status has already changed."* | View the order's current status on `/orders/[id]`. |
| **Reserved stock conflict (`RESERVED_CONFLICT` / `RECONCILIATION_CONFLICT`)** | *"Recorded or counted stock is lower than stock reserved for confirmed orders."* Lists the affected orders. | Open the listed order (`/orders/[id]`) to cancel or update it, then try again. |
| **Item or order missing (`NOT_FOUND`)** | *"This order or item could not be found."* | Return to **Orders** (`/orders`) or **Inventory** (`/inventory`). |
| **Invalid input (`VALIDATION_ERROR`)** | *"Please check the entered quantity, text length, or required fields."* | Fix the highlighted field and submit again. |
| **Signed out / session expired (`UNAUTHORIZED`)** | *"Your session has expired. Please sign in again."* | Go to **Sign In** (`/login`). |