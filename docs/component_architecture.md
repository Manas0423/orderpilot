# OrderPilot — Component Architecture (v0.2)

## 1. Architecture Rules & Boundaries
* **UI to API Only:** Components under `/app/(app)/**` and `/components/**` read/write only through Next.js route handlers (`/app/api/**`) and `/lib/schemas` types. Components never write to Supabase tables or call SQL RPC functions directly.
* **Defined Error Codes Only:** Every error code handled by the UI is one of the codes defined in the API specification (Section 11): `VALIDATION_ERROR`, `EXTRACTION_FAILED`, `UNAUTHORIZED`, `NOT_FOUND`, `INVALID_STATE`, `UNRESOLVED_ITEMS`, `INSUFFICIENT_STOCK`, `LOW_STOCK_NOT_ACKNOWLEDGED`, `DUPLICATE_REQUEST`, `RESERVED_CONFLICT`, `RECONCILIATION_CONFLICT`, `VERSION_CONFLICT`.
* **Defined Routes Only:** All navigation links and redirects point strictly to `/login`, `/orders`, `/orders/new`, `/orders/[id]`, `/counter-sale`, `/inventory`, `/inventory/adjust`, `/inventory/reconcile`, and `/catalogue`.

---

## 2. Error Response & `error.details` Type Reference
API error responses follow `{ ok: false, error: { code: ApiErrorCode, message: string, details?: ApiErrorDetails } }`.

```ts
export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "EXTRACTION_FAILED"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "INVALID_STATE"
  | "UNRESOLVED_ITEMS"
  | "INSUFFICIENT_STOCK"
  | "LOW_STOCK_NOT_ACKNOWLEDGED"
  | "DUPLICATE_REQUEST"
  | "RESERVED_CONFLICT"
  | "RECONCILIATION_CONFLICT"
  | "VERSION_CONFLICT";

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
  fields?: Record<string, string>;
  /** Shortages returned on 409 INSUFFICIENT_STOCK */
  shortages?: StockShortageDetail[];
  /** Low-stock items returned on 409 LOW_STOCK_NOT_ACKNOWLEDGED */
  low_stock_lines?: LowStockLineDetail[];
  /** Unresolved item IDs on 409 UNRESOLVED_ITEMS */
  unresolved_item_ids?: string[];
  /** Orders holding reservations blocking adjust or reconciliation commit */
  conflicting_orders?: ConflictingOrderDetail[];
  /** Current server order version on 409 VERSION_CONFLICT */
  current_version?: number;
}
```

---

## 3. Component Catalog, Interfaces & Responsibilities

### Layout & Shared UI Components

| Component | Key Props / Inputs | Responsibilities |
| :--- | :--- | :--- |
| `AppShell` | `shopName`, `userEmail`, `lastReconciledAt`, `p1Enabled`, `children` | Renders desktop sidebar and mobile bottom bar linking only to defined routes (`/orders`, `/orders/new`, `/counter-sale`, `/inventory`, `/catalogue`, and P1 `/inventory/adjust`, `/inventory/reconcile`). |
| `NetworkStatusBanner` | `isOnline: boolean` | Displays a clear no-connection notice when offline so users know writes require internet and are not queued locally. |
| `SourceTag` | `source: "ai_read" \| "db_verified"` | Renders the **"AI-read"** tag on extracted text or **"DB Verified"** tag on prices/options/stock. |
| `StockBadge` | `available: number`, `stockUnit`, `lowStock?: boolean` | Displays **"System stock (recorded)"** availability cleanly with semantic color styling. |
| `CurrencyText` | `paise: number` | Formats integer paise into readable Rupee amounts (`₹`) using `tabular-nums`. |
| `ConfirmActionModal` | `open`, `title`, `description`, `confirmLabel`, `danger?: boolean`, `isSubmitting`, `onConfirm`, `onCancel` | Provides the required confirmation step and busy lock before stock-changing or terminal actions run. |
| `ErrorAlert` | `code: ApiErrorCode`, `message?: string`, `details?: ApiErrorDetails`, `onActionSelect?` | Maps any `ApiErrorCode` to plain shopkeeper language and renders structured shortages (`INSUFFICIENT_STOCK`) or conflicting order links (`RESERVED_CONFLICT`, `RECONCILIATION_CONFLICT`). |

### Orders & Clarification Components

| Component | Key Props / Inputs | Responsibilities |
| :--- | :--- | :--- |
| `OrderKPIStrip` | `counts: { needsClarification: number; pendingApproval: number; confirmed: number; lowStock: number }`, `onSelectFilter` | Shows quick operational counts and filters `/orders` or opens `/inventory?low_stock=true`. |
| `MessagePasteForm` | `onSuccess: (orderId: string) => void` | Collects `customer_label` and `message` (up to 1,000 chars), calls `POST /api/orders/parse`, and routes to `/orders/[id]`. |
| `OrderLineItemCard` | `item`, `editable: boolean`, `version: number`, `onClarify`, `onUpdateItem`, `onOpenPicker` | Renders a line item by state (`resolved`, `ambiguous`, `not_found`, `skipped_unavailable`) and enforces integer vs. decimal quantity input by `sell_mode`. |
| `ClarificationPicker` | `item`, `questionText: string`, `onSelectOption`, `onSubmitReplyText?` | Renders DB-generated variant options (label, price, stock), a **Copy Question** button, and optional P1 `reply_text` input. |
| `ManualProductPickerModal` | `open`, `catalogue`, `onSelectVariant`, `onClose` | Lets the shopkeeper pick an active shop variant for a `not_found` line or add a new manual line (`POST /api/orders/:id/items`). |
| `LowStockAcknowledgement` | `warnings: LowStockLineDetail[]`, `checked: boolean`, `onChange: (checked: boolean) => void` | Displays low-stock items in amber and requires checking **"I have checked the shelf"** before confirmation. |
| `OrderLifecycleActions` | `order`, `hasUnresolvedRequired`, `lowStockWarnings`, `shelfChecked`, `onRefreshOrder` | Drives `POST /api/orders/:id/confirm`, `/complete`, `/cancel`, and `/reject` with `idempotency_key` and handles `INSUFFICIENT_STOCK`, `LOW_STOCK_NOT_ACKNOWLEDGED`, and `VERSION_CONFLICT`. |

### Counter Sale & Inventory Components

| Component | Key Props / Inputs | Responsibilities |
| :--- | :--- | :--- |
| `CounterCatalogueGrid` | `items`, `searchQuery`, `onSearchChange`, `onAddVariant` | Searches active products/variants and displays tap targets with live recorded availability. |
| `CounterSaleCart` | `cartLines`, `onUpdateQty`, `onRemoveLine`, `onSaleRecorded` | Manages quantities (whole packs for `packaged`, decimal allowed for `loose`) and submits `POST /api/counter-sales` with `idempotency_key`. |
| `VoiceSaleRecorder` *(P1)* | `onParsedItems` | Captures spoken text (`hi-IN` / `en-IN`) into an editable transcript and calls `POST /api/counter-sales/parse` without changing stock. |
| `InventoryList` | `rows`, `p1BadgesEnabled?: boolean`, `onVerifyVariant?` | Displays **"System stock (recorded)"** (`available`, `on_hand`, `reserved`), `last_stock_verified_at` (or `"Never"`), and optional P1 confidence badges. |
| `StockAdjustForm` *(P1)* | `variants`, `onSuccess` | Submits `delta` or `set` adjustments with a required reason via `POST /api/inventory/adjust` and shows any `RESERVED_CONFLICT` orders. |
| `ReconciliationWorkspace` *(P1)* | `variants`, `onCommitted` | Submits physical counts via `POST /api/reconciliations`, displays differences and any `RECONCILIATION_CONFLICT` orders with links to `/orders/[id]`, and commits via `POST /api/reconciliations/:id/commit`. |