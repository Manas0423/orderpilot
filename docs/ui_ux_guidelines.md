# OrderPilot — UI/UX Design Guidelines (v0.3)

Supports D44's separate customer-facing storefront and owner application, with approved OTP-authenticated checkout, fulfilment and order history. The storefront uses shop branding and a restrained khata-paper/modern product-card visual direction. Also includes the approved CSV/Excel import workflow. Customer pages never expose exact stock quantities or private shop data.

## 1. Design Philosophy & Core Principles
OrderPilot is built for non-technical retail shopkeepers (such as Kirana store owners and order operators) working in busy, mixed-language environments (Hindi, Hinglish, and English). Every screen prioritizes speed, clarity, and honest inventory state.

* **Honest Inventory Over Illusion:** Stock numbers are never presented as guaranteed physical counts. Every inventory view must display the label **"System stock (recorded)"** alongside `last_stock_verified_at` (or `"Never"` when unverified).
* **Terminology Discipline:** In-store sales are strictly called **Counter Sale**. The term *"offline sale"* is never used in UI copy, labels, or routes. Because **No-Internet Mode** is out of scope, losing internet connectivity shows a clear connection banner and does not queue writes locally.
* **AI Transparency & Determinism:** Text extracted by AI is marked with an **"AI-read"** tag. Prices, variant options, and stock figures always come from the database. AI never invents product IDs, prices, clarification options, or stock numbers.
* **Bilingual Static Labels:** Key actions, headings, and status labels use clear English paired with plain Hindi/Hinglish labels so shopkeepers can read them comfortably at a glance.
* **Mobile-First Ergonomics:** Designed starting at `375px` width for single-hand phone use at the counter, scaling cleanly to tablet and desktop screens.

---

## 2. Color System & Semantic Tokens (Tailwind CSS)
Use a high-contrast light surface palette suited to brightly lit shops and outdoor glare.

| Token Role | Tailwind Classes | Hex Reference | Where Used |
| :--- | :--- | :--- | :--- |
| **Page Background** | `bg-slate-50` | `#F8FAFC` | Main application canvas |
| **Card / Surface** | `bg-white` | `#FFFFFF` | Order cards, line cards, modals, panels |
| **Border / Divider** | `border-slate-200` | `#E2E8F0` | Card outlines, table dividers, inputs |
| **Primary Action** | `bg-indigo-600 hover:bg-indigo-700 text-white` | `#4F46E5` | Main buttons (`Parse Message`, `Confirm Order`, `Record Sale`) |
| **Primary Text** | `text-slate-900` | `#0F172A` | Headings, product names, prices, stock counts |
| **Secondary Text** | `text-slate-600` | `#475569` | Hints, timestamps, secondary labels |
| **Resolved / Verified** | `bg-emerald-50 text-emerald-800 border-emerald-200` | `#065F46` | Resolved lines, completed orders, P1 `Verified` badge (within 7 days) |
| **Attention / Low Stock** | `bg-amber-50 text-amber-900 border-amber-300` | `#92400E` | Needs clarification, low-stock warning, P1 `Stale` badge (over 7 days) |
| **Alert / Shortage / Error** | `bg-rose-50 text-rose-900 border-rose-300` | `#9F1239` | Not found lines, insufficient stock, reconciliation conflict, no connection |
| **Reserved / Pending** | `bg-sky-50 text-sky-900 border-sky-200` | `#075985` | Confirmed orders (stock reserved), pending approval status |
| **Neutral / Skipped** | `bg-slate-100 text-slate-700 border-slate-200` | `#334155` | Skipped conditional lines, cancelled/rejected orders, P1 `Unverified` badge |

---

### Storefront-specific visual direction (D44)
The public storefront uses cream paper, subtle notebook ruling and red margin details, with modern pastel product cards, restrained shadows and clean spacing. Keep readable typography and shop branding. This direction is specific to customer storefront screens; the owner dashboard palette above remains as defined.

## 3. Typography & Numeric Readability
* **Fonts:** `Inter` for Latin/Hinglish text and `Noto Sans Devanagari` for Hindi text via `next/font/google`.
* **Tabular Figures:** Apply `tabular-nums` to all prices (`₹`), quantities, and stock counts so numbers align cleanly in lists, cards, and tables.

| Text Role | Tailwind Classes | Weight | Notes |
| :--- | :--- | :--- | :--- |
| **Page Title** | `text-xl md:text-2xl` | `font-bold` | Concise screen heading |
| **Section / Card Title** | `text-base md:text-lg` | `font-semibold` | Order summary, customer label, modal title |
| **Body & Form Inputs** | `text-base` (`16px`) | `font-normal` / `font-medium` | Prevents unwanted mobile input zoom |
| **Hindi / Helper Sub-label** | `text-xs` (`12px`) | `font-normal` | Short bilingual or explanatory label |
| **Status / Source Pill** | `text-xs` (`12px`) | `font-semibold` | `AI-read`, status badges, stock confidence |
| **Price & Stock Numbers** | `text-base md:text-lg tabular-nums` | `font-bold` | High-contrast scannable figures |

---

## 4. Spacing, Touch Targets & Layout Rhythm
* **Spacing Grid:** Use `4px`-based spacing (`p-3`, `p-4`, `p-5`, `gap-3`, `gap-4`). Keep cards breathable with `p-4` on mobile and `p-5` on desktop.
* **Touch Targets:** Every button, option card, stepper control, and checkbox must have at least a `48px × 48px` (`min-h-12 min-w-12`) tap area with at least `8px` (`gap-2`) spacing between adjacent actions.
* **Sticky Action Bars:** Primary stock-changing actions (`Confirm Order`, `Complete Order`, `Record Sale`) stay accessible via a bottom sticky bar on mobile above the bottom navigation bar.

---

## 5. Responsive Behavior & Defined Routes
OrderPilot defines the following application routes:
* `/shop/[shopSlug]` — Public branded catalogue, customer cart and checkout
* `/customer/login` — Customer name/mobile OTP verification
* `/customer/orders` — Verified customer tracking, order history and reorder
* `/customer/addresses`, `/customer/profile`, `/customer/help` — Proposed route decomposition for the approved Saved Addresses, My Profile and Help & Support sections; route topology is a technical design choice
* `/login` — Shop member sign-in
* `/orders` — Orders list and status tabs
* `/orders/new` — Paste customer message and parse
* `/orders/[id]` — Order detail, clarifications, and lifecycle actions
* `/counter-sale` — Manual counter sale (and P1 voice counter sale)
* `/inventory` — Recorded stock list and verification timestamps
* `/inventory/adjust` — required MVP (sequenced after P0) single/bulk actual-count adjustment, reason entry, and reversal
* `/inventory/reconcile` — P1 physical stock reconciliation
* `/catalogue` — Catalogue products, variants, and aliases
* `/catalogue/import` — CSV/Excel template download, upload, validation preview and owner-confirmed atomic import
* `/customers` — Basic customer search and archived/restored records

### Mobile (`375px – 767px`)
* **Top Bar:** Shop name + connection status indicator. When offline, shows a clear no-connection banner explaining that changes cannot be saved without internet and no offline queue is used.
* **Bottom Navigation Bar (5 primary P0 routes):**
  * **Orders** (`/orders`)
  * **New Order** (`/orders/new`)
  * **Counter Sale** (`/counter-sale`)
  * **Inventory** (`/inventory`)
  * **Catalogue** (`/catalogue`)

### Tablet (`768px – 1023px`)
* Compact navigation rail or top/side bar with clear labels and icons.
* On `/orders/[id]`, displays customer message/summary and line items side-by-side in a responsive 2-column grid.

### Desktop (`≥ 1024px`)
* **Left Sidebar Navigation:**
  * Shop name header
  * **P0 Links:** `Orders` (`/orders`), `New Order` (`/orders/new`), `Counter Sale` (`/counter-sale`), `Inventory` (`/inventory`), `Catalogue` (`/catalogue`)
  * **Inventory links:** `Adjust Stock` (`/inventory/adjust`) is required for MVP; `Reconcile Stock` (`/inventory/reconcile`) retains its P1 enablement.
  * Account email and `Sign Out` control in the sidebar footer

---

## 6. Interaction & Safety Standards
* **Confirm Step + Loading + Result Toast:** Every stock-changing action (`confirm`, `complete`, `cancel` on a confirmed order, `counter-sale`, and required-MVP `adjust` / P1 `reconcile` commit) has a clear confirmation step, disables the button while in flight, sends an `idempotency_key`, and shows a plain-language result toast.
* **Low-Stock Shelf Check:** When a required item is at or below its low-stock threshold (`available <= low_stock_threshold`), the UI highlights it in amber and requires checking **"I have checked the shelf"** before confirming the order.
* **Live Price Updates:** Before first confirmation, show the catalogue price used for confirmation. For confirmed-order edits, preserve the existing item price through quantity/catalogue changes; price new items from current catalogue; allow explicit owner override. Show the override clearly and record every edit/override in immutable audit history. Do not infer the price for a replaced variant.
* **Customer storefront:** require name/mobile OTP for online order placement; keep session until logout/secure expiry. Show shop name/logo/colours in a restrained khata-paper and highlighted-card design. Search name/brand/category; category and All Products/In Stock filters; price ascending/descending and name A–Z sorts. Product cards have variant selector; product detail shows description, variants, prices and availability. Shopkeeper photo upload is optimized/compressed with an attractive placeholder when absent. Show out-of-stock label/disabled Add, no Notify Me and no exact stock count. Cart supports multiple products, plus/minus, removal, persisted cart, item subtotals, product total and separate delivery fee (pickup zero). Revalidate live prices and stock server-side before checkout; do not trust client values. The storefront availability quantity ceiling conflicts with the no-exact-stock rule and remains OPEN — USER DECISION REQUIRED.
* **Customer checkout/account:** show the complete approved summary, verified name/mobile, payment-at-pickup/delivery instruction and Place Order; successful submission shows order number, Pending and View My Order. Offer configured pickup/delivery and shop-configured delivery fee. Delivery address includes house/flat, street, area, city, landmark, PIN and map pin; manually adjust pin even if location permission is denied. Use saved addresses or add one; confirm full address. No map provider is selected. Account sections are exactly My Orders, Saved Addresses, My Profile, Help & Support, Logout. Do not invent detail within My Profile/Help & Support.
* **Tracking:** customer labels are Pending, Confirmed, Preparing, Ready for Pickup, Out for Delivery, Completed, Cancelled. Show order number/date, products/final amount, fulfilment detail and ordinary WhatsApp/Call options. In-app tracking is primary; shopkeeper manual WhatsApp updates are allowed. These are customer-facing labels only; map to existing states and do not add transitions. Customer self-cancel is only while Pending; owner handles confirmed cancellation under D20. History is indefinite; reorder uses current prices/availability and starts an independent Pending order.
* **Storefront navigation and states:** fixed mobile bottom nav Home/house, Categories/grid, My Orders/clipboard-list, Account/user; show icon and text, active highlight and enough bottom padding. Empty cart: Continue Shopping. No results: Clear Filters. Use skeleton cards, network Retry, understandable order failure/Retry, out-of-stock/disabled Add, and success/order number/Pending/View My Order. Reviews/ratings and popularity sorting are excluded from MVP and may be future scope.
* Keep slug lifecycle, duplicate submission UX, privacy/data handling and public abuse thresholds/provider OPEN. Do not introduce backend states or online payment.
* **Import preview:** Show row number, validation issue, and duplicate marker. Do not write any imported row during preview. Require a distinct owner confirmation; on any commit error state that the import did not apply. Import remains all-or-nothing; no idempotency behavior is implied.
* **Payments and receipts:** Customer pays shopkeeper at pickup/delivery; accept full-payment records only (Cash, UPI, Card, Other), no partial/credit or gateway UI. Receipts are basic non-GST receipts; support screen/PDF and native share.
* **Low stock:** Require owner-set threshold per variant and show alerts on dashboard only; do not imply automatic thresholding or push notifications (D34–D35). In storefront, stock quantity remains private; server validates quantity at submit and owner confirm. Do not assume a resolution to the conflicting storefront stock disclosure and quantity-ceiling requirements; this remains OPEN — USER DECISION REQUIRED.
