# OrderPilot — Component Architecture (v0.3)

Owner dashboard and public shop are separate route groups. Public customer routes expose only customer-facing shop catalogue/prices and create pending orders; the owner-only confirm path is the sole route to reserve stock. CSV/Excel import preview is read-only; import commit is one atomic function.

## 1. Architecture Rules & Boundaries
* **UI to API Only:** Components under `/app/(app)/**` and `/components/**` read/write only through Next.js route handlers (`/app/api/**`) and `/lib/schemas` types. Components never write to Supabase tables or call SQL RPC functions directly.
* **Defined Error Codes Only:** Every UI error is defined by `API_SPECIFICATION.md` and the `ApiErrorCode` union below, including `NO_SHOP`, `BUSY`, `INTEGRITY_ERROR`, `INTERNAL_ERROR`, and `DUPLICATE_REQUEST`.
* **Defined Routes Only:** Owner routes include `/login`, `/orders`, `/orders/new`, `/orders/[id]`, `/counter-sale`, `/inventory`, `/inventory/adjust`, `/inventory/reconcile`, `/catalogue`, `/catalogue/import`, and `/customers`. Public customer routes include `/shop/[shopSlug]`, `/customer/login`, `/customer/orders`, `/customer/addresses`, `/customer/profile`, and `/customer/help` as route proposals reflecting the five approved account sections; exact route topology is technical design.

---

## 2. Error Response & `error.details` Type Reference
API error responses follow `{ ok: false, error: { code: ApiErrorCode, message: string, details: ApiErrorDetails } }`. Every error has a details object; use `{}` when there are no safe structured details. Successful retries use `meta.duplicate_request = true`; this is not an error code.

```ts
export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "EXTRACTION_FAILED"
  | "UNAUTHORIZED"
  | "NO_SHOP"
  | "NOT_FOUND"
  | "INVALID_STATE"
  | "UNRESOLVED_ITEMS"
  | "INSUFFICIENT_STOCK"
  | "LOW_STOCK_NOT_ACKNOWLEDGED"
  | "RESERVED_CONFLICT"
  | "RECONCILIATION_CONFLICT"
  | "VERSION_CONFLICT"
  | "RATE_LIMITED"
  | "DUPLICATE_REQUEST"
  | "BUSY"
  | "INTEGRITY_ERROR"
  | "INTERNAL_ERROR";

export interface StockShortageDetail {
  item_id?: string;
  variant_id: string;
  product_name: string;
  variant_label: string;
  requested: number;
  available: number;
  stock_unit: "pack" | "kg" | "l" | "pc";
}

export interface ConflictingOrderDetail {
  order_id: string;
  customer_label: string | null;
  reserved_qty: number;
  status: "confirmed";
}

export interface LowStockLineDetail {
  item_id?: string;
  variant_id: string;
  product_name: string;
  variant_label: string;
  available: number;
  threshold: number;
}

export interface ApiErrorDetails {
  /** Field names or validation notes for VALIDATION_ERROR */
  fields?: Record<string, string[]>;
  /** Current order state and legal next actions */
  current_status?: string;
  allowed_transitions?: string[];
  /** Retry guidance or correlation identifier where applicable */
  retryable?: boolean;
  request_id?: string;
  /** Draft order returned on extraction failure, where created */
  order?: { id: string; status: "draft" };
  /** Shortages returned on 409 INSUFFICIENT_STOCK */
  shortages?: StockShortageDetail[];
  /** Low-stock items returned on 409 LOW_STOCK_NOT_ACKNOWLEDGED */
  low_stock_lines?: LowStockLineDetail[];
  /** Unresolved item IDs on 409 UNRESOLVED_ITEMS */
  unresolved_item_ids?: string[];
  /** Variant-level reservation conflicts */
  variants?: Array<{ variant_id: string; reserved: number; counted?: number }>;
  /** Orders holding reservations blocking either adjust or reconciliation */
  affected_orders?: ConflictingOrderDetail[];
  /** Key/payload mismatch has no additional detail in MVP */
  /** Current server order version on 409 VERSION_CONFLICT */
  current_version?: number;
}
```

---

## 3. Component Catalog, Interfaces & Responsibilities

### Layout & Shared UI Components

| Component | Key Props / Inputs | Responsibilities |
| :--- | :--- | :--- |
| `AppShell` | `shopName`, `userEmail`, `lastReconciledAt`, `children` | Loads identity/shop metadata from `GET /api/me`; renders desktop sidebar and mobile bottom bar linking only to defined routes (`/orders`, `/orders/new`, `/counter-sale`, `/inventory`, `/catalogue`, required MVP `/inventory/adjust`, and P1 `/inventory/reconcile`). |
| `NetworkStatusBanner` | `isOnline: boolean` | Displays a clear no-connection notice when offline so users know writes require internet and are not queued locally. |
| `SourceTag` | `source: "ai_read" \| "db_verified"` | Renders the **"AI-read"** tag on extracted text or **"DB Verified"** tag on prices/options/stock. |
| `StockBadge` | `available: number`, `stockUnit`, `lowStock?: boolean` | Displays **"System stock (recorded)"** availability cleanly with semantic color styling. |
| `CurrencyText` | `paise: number` | Formats integer paise into readable Rupee amounts (`₹`) using `tabular-nums`. |
| `PublicShopShell` | `shopSlug`, public shop branding | Loads only public shop fields/catalogue; no owner session required and no inventory/private fields returned. |
| `ConfirmActionModal` | `open`, `title`, `description`, `confirmLabel`, `danger?: boolean`, `isSubmitting`, `onConfirm`, `onCancel` | Provides the required confirmation step and busy lock before stock-changing or terminal actions run. |
| `ErrorAlert` | `code: ApiErrorCode`, `message?: string`, `details?: ApiErrorDetails`, `onActionSelect?` | Maps API errors to plain shopkeeper language, renders stock/conflict details, offers retry for `BUSY`, routes `NO_SHOP` to the no-shop state, and uses a safe generic message for internal errors. |

### Orders & Clarification Components

| Component | Key Props / Inputs | Responsibilities |
| :--- | :--- | :--- |
| `OrderKPIStrip` | `counts: { needsClarification: number; pendingApproval: number; confirmed: number; lowStock: number }`, `onSelectFilter` | Shows `meta.status_counts` from `GET /api/orders` plus low-stock count from `/api/inventory?low_stock=true`; filters `/orders` or opens inventory. |
| `MessagePasteForm` | `onSuccess: (orderId: string) => void` | Collects `customer_label` and `message` (up to 1,000 chars), calls `POST /api/orders/parse`, and routes to `/orders/[id]`. |
| `PublicCatalogueCart` | `shopSlug`, allow-listed public catalogue, cart state | Provides name/brand/category search; category and availability filters; approved sorts; one product card with variant selector; product detail and image/placeholder; multi-product persistent cart, subtotals and checkout. Never trusts client prices/stock; server revalidates. No exact stock count is public. The conflict between the storefront availability quantity ceiling and no-exact-stock rule remains OPEN — USER DECISION REQUIRED. |
| `CustomerOtpSession` | verified name/mobile, session state | Requires OTP verification before online order placement; no guest checkout; preserves session until logout/secure expiry. |
| `CustomerAccount` | verified customer session | Provides only My Orders, Saved Addresses, My Profile, Help & Support and Logout; page/route details beyond the approved sections are not inferred. |
| `SavedAddressEditor` | address fields and pin | Captures house/flat, street, area, city, landmark, PIN and map pin; manual pin adjustment works without location permission. Provider is unspecified. |
| `StorefrontOrderTracking` | owned order, approved display labels | Shows number/date, items/final amount, fulfilment details, WhatsApp/Call, and in-app tracking. Maps only to existing backend states; intermediate label mapping remains technical design. |
| `StorefrontBottomNavigation` | active section | Fixed mobile Home/Categories/My Orders/Account navigation with labeled icons, active highlight and page bottom spacing. |
| `StorefrontSettingsForm` | shop storefront configuration | Owner-only editing of shop name/branding, logo, contact phone, enabled pickup/delivery and configured delivery fee; photo handling must optimize/compress images. Route and storage are technical proposals. |
| `OrderLineItemCard` | `item`, `editable: boolean`, `version: number`, `onClarify`, `onUpdateItem`, `onOpenPicker`, `onOverridePrice?` | Uses order detail `clarifications[]`; versioned edits are available to the owner in draft/clarification/pending/confirmed states. Confirmed edits preserve price snapshots, allow explicit owner override via `unit_price_paise_override`, record immutable edit/override history, and recheck/update reservations atomically. |
| `ClarificationPicker` | `item`, `questionText: string`, `onSelectOption`, `onSubmitReplyText?` | Renders DB-generated variant options (label, price, stock), a **Copy Question** button, and optional P1 `reply_text` input. |
| `ManualProductPickerModal` | `open`, `catalogue`, `onSelectVariant`, `onClose` | Lets the shopkeeper pick an active shop variant for a `not_found` line or add a new manual line (`POST /api/orders/:id/items`). |
| `LowStockAcknowledgement` | `warnings: LowStockLineDetail[]`, `checked: boolean`, `onChange: (checked: boolean) => void` | Displays low-stock items in amber and requires checking **"I have checked the shelf"** before confirmation. |
| `OrderLifecycleActions` | `order`, `hasUnresolvedRequired`, `lowStockWarnings`, `shelfChecked`, `onRefreshOrder` | Drives `POST /api/orders/:id/confirm`, `/complete`, `/cancel`, and `/reject` with `idempotency_key` and handles `INSUFFICIENT_STOCK`, `LOW_STOCK_NOT_ACKNOWLEDGED`, and `VERSION_CONFLICT`. |

### Counter Sale & Inventory Components

| Component | Key Props / Inputs | Responsibilities |
| :--- | :--- | :--- |
| `CounterCatalogueGrid` | `items`, `searchQuery`, `onSearchChange`, `onAddVariant` | Searches active products/variants via catalogue `q` (including aliases and `name_hi`) and displays tap targets with live recorded availability. |
| `CounterSaleCart` | `cartLines`, `onUpdateQty`, `onRemoveLine`, `onSaleRecorded` | Manages quantities (whole packs for `packaged`, decimal allowed for `loose`) and submits `POST /api/counter-sales` with `idempotency_key`. |
| `CounterSalePriceEditor` | `line`, `cataloguePricePaise` | Allows a sale-specific price override, stores actual sale price in paise and leaves catalogue price unchanged (D2–D3). |
| `VoiceSaleRecorder` *(P1)* | `onParsedItems` | Captures spoken text (`hi-IN` / `en-IN`) into an editable transcript and calls `POST /api/counter-sales/parse` without changing stock. |
| `InventoryList` | `rows`, `p1BadgesEnabled?: boolean`, `onVerifyVariant?` | Displays **"System stock (recorded)"** (`available`, `on_hand`, `reserved`), `last_stock_verified_at` (or `"Never"`), and optional P1 confidence badges. |
| `StockAdjustForm` *(required MVP, sequenced after P0)* | `variants`, `onSuccess` | Supports single or bulk actual-count entry with mandatory predefined/custom reason; displays the calculated difference; submits one atomic idempotent batch to `POST /api/inventory/adjust`; shows `RESERVED_CONFLICT` orders; supports reversal without changing the original audit entry. |
| `CatalogueImportWorkspace` | `templateFormats`, `preview`, `onCommit` | Downloads CSV/XLSX template; uploads and previews row validation, duplicate and invalid-row markers; writes nothing until explicit owner confirmation; commit succeeds in full or reports no rows imported. |
| `CustomerDirectory` | `query`, `customers` | Supports name/phone search, archive/restore and order history; saved records require name and phone, order linkage is optional. |
| `ReconciliationWorkspace` *(P1)* | `variants`, `onCommitted` | Submits physical counts via `POST /api/reconciliations`, displays differences and any `RECONCILIATION_CONFLICT` orders with links to `/orders/[id]`, and commits via `POST /api/reconciliations/:id/commit`. |
