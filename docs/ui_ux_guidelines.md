# OrderPilot — UI/UX Design Guidelines (v0.2)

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
* `/login` — Shop member sign-in
* `/orders` — Orders list and status tabs
* `/orders/new` — Paste customer message and parse
* `/orders/[id]` — Order detail, clarifications, and lifecycle actions
* `/counter-sale` — Manual counter sale (and P1 voice counter sale)
* `/inventory` — Recorded stock list and verification timestamps
* `/inventory/adjust` — P1 manual stock adjustment
* `/inventory/reconcile` — P1 physical stock reconciliation
* `/catalogue` — Catalogue products, variants, and aliases

### Mobile (`375px – 767px`)
* **Top Bar:** Shop name + connection status indicator. When offline, shows a clear no-connection banner explaining that changes cannot be saved without internet and no offline queue is used.
* **Bottom Navigation Bar (4 primary P0 routes):**
  * **Orders** (`/orders`)
  * **New Order** (`/orders/new`)
  * **Counter Sale** (`/counter-sale`)
  * **Inventory** (`/inventory`)

### Tablet (`768px – 1023px`)
* Compact navigation rail or top/side bar with clear labels and icons.
* On `/orders/[id]`, displays customer message/summary and line items side-by-side in a responsive 2-column grid.

### Desktop (`≥ 1024px`)
* **Left Sidebar Navigation:**
  * Shop name header
  * **P0 Links:** `Orders` (`/orders`), `New Order` (`/orders/new`), `Counter Sale` (`/counter-sale`), `Inventory` (`/inventory`), `Catalogue` (`/catalogue`)
  * **P1 Links (when enabled):** `Adjust Stock` (`/inventory/adjust`), `Reconcile Stock` (`/inventory/reconcile`)
  * Account email and `Sign Out` control in the sidebar footer

---

## 6. Interaction & Safety Standards
* **Confirm Step + Loading + Result Toast:** Every stock-changing action (`confirm`, `complete`, `cancel` on a confirmed order, `counter-sale`, and P1 `adjust` / `reconcile` commit) has a clear confirmation step, disables the button while in flight, sends an `idempotency_key`, and shows a plain-language result toast.
* **Low-Stock Shelf Check:** When a required item is at or below its low-stock threshold (`available <= coalesce(low_stock_threshold, shops.default_low_stock)`), the UI highlights it in amber and requires checking **"I have checked the shelf"** before confirming the order.
* **Live Price Updates:** Because confirmation re-reads current prices from the database, the UI shows the updated total clearly if prices changed while the order was in draft or clarification.