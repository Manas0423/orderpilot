# OrderPilot Decision Log

**Status:** Approved decisions below were recovered from the earlier OrderPilot ChatGPT discussion. Status reflects the approval; any item marked “verify detail” is a narrow scope/mapping question, not a reversal of approval.

## Approved product decisions D1–D44

The wording below was recovered from the project's prior product-decision discussions, including the explicit correction to D23. D44 is the separately approved customer-ordering decision. IDs are distinct from legacy schema proposal IDs and the retained AD/A/PD decisions. Where approval selected a capability but did not freeze implementation details, those details remain undecided; recommendations are not promoted to approvals.

| ID | Status | Approved scope | Verification note |
|---|---|---|---|
| D1 | APPROVED | Open registration: users register with email/password; each new user gets their own shop and becomes its owner; shop creation/membership are server-side; shops are isolated. | Email verification additionally required by D10. |
| D2 | APPROVED | Preserve exact paise; support prices to two decimal places and do not round totals to whole rupees. | Monetary storage/line rounding must remain consistent. |
| D3 | APPROVED | Allow shopkeeper price override for an individual counter sale; preserve catalogue price and store the sale-specific actual price. | Does not decide pricing for edits to already-confirmed customer orders. |
| D4 | APPROVED | Reservations do not expire automatically; stock remains reserved until shopkeeper cancels or completes the order. | No background expiry job. |
| D5 | APPROVED | Display human-readable order numbers such as `ORD-0001`; retain UUIDs internally for keys and references. | Number generation/uniqueness is technical detail. |
| D6 | APPROVED | AI may suggest product aliases, but a shopkeeper must approve a suggestion before it is saved. | No automatic alias creation. |
| D7 | APPROVED | Store original customer messages, extracted structured data, processing status and relevant errors; do not retain complete prompts/model traces by default; restrict access. | Retention is set by D9. |
| D8 | APPROVED | Conditional items are optional: continue with available items, skip unavailable conditional items, and show skipped items clearly; never silently remove them. | — |
| D9 | APPROVED | Retain AI logs for 30 days, then automatically delete them; restrict access and do not store full prompts/traces by default. | Coordinate raw-message and extraction retention. |
| D10 | APPROVED | Open registration requires email verification before new shop owners can access the dashboard; shop creation and membership happen securely server-side. | — |
| D11 | APPROVED | Support both secure, time-limited email password-reset links and email OTP password recovery. | — |
| D12 | APPROVED | Duplicate shop names are allowed; shops are identified by unique internal IDs. | No global uniqueness on shop name. |
| D13 | APPROVED | Each new shop starts with an empty catalogue; no sample products or inventory are inserted automatically. | — |
| D14 | APPROVED | MVP uses INR; design permits additional currencies later, but multi-currency selection is not in MVP. | — |
| D15 | APPROVED | No GST calculations, tax components, GST invoices or reports in MVP; prices are stored/displayed and shopkeepers handle taxes separately. | — |
| D16 | APPROVED | Support common units (piece, kg, gram, litre, ml, packet) and custom shop units; quantities respect the selected unit. | Exact custom-unit validation/normalization is technical detail. |
| D17 | APPROVED | Block negative inventory. Sales, reservations, and stock corrections cannot make stock negative; there is no override. | No negative-stock override. |
| D18 | APPROVED | Returns, refunds, and product exchanges are excluded from the MVP. | Keep outside MVP. |
| D19 | APPROVED | One owner account per shop; no employee invitations, staff roles, or shared logins in the MVP. | Owner-only access. |
| D20 | APPROVED | The owner may cancel a confirmed order; release its reservations and preserve cancellation history. No automatic reservation expiry. | Cancellation remains an explicit owner action. |
| D21 | APPROVED | The owner may edit a confirmed order. Recheck availability and update reservations safely and transactionally; use order versions to prevent conflicting edits. Existing confirmed items retain their original unit price; quantity-only edits do not change unit price; catalogue price changes never automatically reprice confirmed orders; newly added items use the current catalogue price when added; the owner may explicitly override an item's price; every order edit and price override preserves audit history. | The pricing and audit rules were explicitly approved on 2026-12-12. Transaction/version mechanics remain specified in the API, schema and inventory sync docs. Do not extend the price rule for replacing a variant without an explicit requirement. |
| D22 | APPROVED | Basic payment tracking: unpaid, partially paid and fully paid status, plus amount and method. No payment gateway/online collection; refunds excluded. | D23 narrows accepted payment to full payment only. |
| D23 | APPROVED | Latest choice replaces earlier trusted-customer credit approval: no partial payment, outstanding balance, pay-later facility or customer credit; orders must be paid in full. | No credit-limit or trusted-credit workflow in MVP. |
| D24 | APPROVED | Record full payments using Cash, UPI, Card or Other; manual recording only, no payment gateway. | — |
| D25 | APPROVED | Basic customer records: name, phone and order history; customer details optional when creating an order; no advanced analytics/profiles. | — |
| D26 | APPROVED | Both name and phone are required when saving a customer; customer details remain optional on an order, so walk-ins need no saved profile. | — |
| D27 | APPROVED | Phone number is unique per shop; different shops may use the same number. Lookup uses phone. | — |
| D28 | APPROVED | Archive customers instead of permanent deletion; archived customers leave normal lists while history/audit links remain. Permanent deletion is outside MVP. | — |
| D29 | APPROVED | Restore archived customer records and retain order history; do not create a duplicate for a returning customer. | — |
| D30 | APPROVED | Search customers by either name or phone. | — |
| D31 | APPROVED | Preserve completed and cancelled order history indefinitely; no age-based deletion. Shop/account deletion requires a separate retention policy. | — |
| D32 | APPROVED | Provide on-screen and downloadable/shareable PDF receipts containing shop name, human-readable order number, items, quantities, prices and payment status; these are not GST invoices. | — |
| D33 | APPROVED | Allow PDF download and native/device sharing (including WhatsApp where supported); no dedicated WhatsApp integration is required. | — |
| D34 | APPROVED | Low-stock warnings and item count appear on the dashboard only; no push/browser/mobile notification in MVP. | — |
| D35 | APPROVED | Shopkeeper sets a separate low-stock threshold per product variant; dashboard alerts use that threshold; no automatic calculation. | — |
| D36 | APPROVED | Stock changes use reason-based adjustments; owner enters corrected stock quantity, reason is mandatory, history records every change, and silent overwrite is not allowed. | Specific predefined list remains undecided under D40. |
| D37 | APPROVED | Preserve inventory adjustment history indefinitely; no automatic deletion based on age. | — |
| D38 | APPROVED | Owner's inventory adjustment applies immediately; no second-person approval workflow; permanent history is retained. | — |
| D39 | APPROVED | An incorrect stock adjustment can be reversed with an opposite adjustment. Keep the original adjustment unchanged and preserve the complete audit history. | A proposed route and direct ledger source link are documented. Batch granularity and one-time reversal policy remain OPEN — USER APPROVAL REQUIRED. |
| D40 | APPROVED | Offer predefined and custom inventory-adjustment reasons. A reason is mandatory, and adjustment history preserves it. | The approved source does not supply the predefined reason list. |
| D41 | APPROVED | For stock adjustments, the shopkeeper enters actual counted stock; OrderPilot calculates and records the difference. | — |
| D42 | APPROVED | Bulk inventory adjustment is included in the MVP. | Bulk is a required MVP capability. |
| D43 | APPROVED | Bulk adjustment is atomic: if any item fails, roll back the entire operation; no partial stock changes are saved. | One transactional operation; failures must leave all affected inventory and ledger state unchanged. |
| D44 | APPROVED | Both order channels: (1) customer sends a WhatsApp/other message and shopkeeper manually pastes/shares it; AI extracts a structured draft; owner reviews and confirms; (2) each shop has a shop-specific public catalogue, cart and checkout/direct submission; customer order enters owner dashboard pending confirmation. Reserve stock only after owner confirmation. Automatic WhatsApp Business API integration is future scope. | Further approved storefront requirements are recorded in “D44 approved storefront specifications” below. Remaining unresolved topics stay listed separately; do not infer them. |

### D44 approved storefront specifications (product-owner approval)

These are approved elaborations of D44, not new decision IDs. They do not change D20, D21, D23–D26, D31, D33 or the existing backend order states.

| Area | Approved requirement |
|---|---|
| Store identity/design | Each shop has its own storefront using the shopkeeper's shop name, logo and colours. Use a restrained hybrid of khata/notebook-paper background and modern highlighted product cards; decoration must not reduce readability. |
| Customer access | No guest checkout. Online ordering requires customer name and mobile number verified by OTP. After verification, keep the customer signed in until logout or secure session expiry; do not require OTP on every shop-link visit. This does not change optional order customer details for owner-recorded counter/walk-in orders under D25/D26. |
| Fulfilment | Support pickup and home delivery subject to shopkeeper-configured availability. Pickup has no delivery charge. Shopkeeper configures delivery charge; show it before submission. Delivery requires a full address and map location pin; customer can manually choose/adjust the pin if location permission is denied. No map provider or paid API is selected. |
| Payment | Customer pays the shopkeeper at pickup/delivery. No gateway or online collection. Shopkeeper manually records full payment through Cash, UPI, Card or Other; D23/D24 still exclude partial payment, customer credit and pay-later. |
| Catalogue | Show out-of-stock products with a clear label, disable Add for unavailable items, and omit “Notify Me”. Never expose exact stock quantity. Use one card per product with a variant/size selector. Enforce quantity availability at the server at checkout and again at shopkeeper confirmation. |
| Order lifecycle | Public order maps to existing `pending_approval` state and is shown as “Pending”; submission does not reserve stock. Only owner confirmation performs existing stock validation, version check, reservation and audit. Customer cancellation is allowed only while pending; after confirmation, only the shopkeeper can cancel under D20. Do not add backend states. |
| Contact/updates | Provide ordinary shop-specific WhatsApp and Call links. In-app order tracking is the source of truth; shopkeepers may send manual WhatsApp updates. Automatic WhatsApp Business API integration/notifications remain future scope. |
| History/reorder | Customers can view complete order history indefinitely. “My Orders” offers Reorder, which uses current catalogue prices and availability; unavailable items are clearly identified and never silently added. Reorder creates an independent Pending order and uses normal checkout/confirmation. |
| Reviews and ratings | Reviews and star ratings are excluded from MVP and may be considered for a future version. |
| Account page | Include exactly these approved sections: My Orders, Saved Addresses, My Profile, Help & Support, Logout. Further account features are not approved. |
| Search and discovery | Search product name, brand and category; filter by category and availability (All Products / In Stock); sort price low to high, price high to low, or name A–Z. Popularity sorting is future scope. |
| Product content and imagery | Shopkeeper may upload product photos; name is required, short description/brand/category optional. Show an attractive placeholder when no image exists and optimize/compress uploads. Product detail shows description, variants, prices and availability. |
| Cart and checkout | Multi-product cart with plus/minus quantity, removal, item subtotals, product total and separate delivery charge (pickup fee zero). Customer quantity cannot exceed currently available stock shown by the storefront. Cart persists across refreshes/browser restarts until placement or clearing. Revalidate live catalogue prices and stock before checkout; server is authoritative and client values are untrusted. The quantity-ceiling rule is in conflict with the no-exact-stock rule, as recorded below. |
| Delivery address | Saved-address selection or new address with house/flat, street, area, city, landmark and PIN; map pin with manual adjustment. Manual entry/pin must work if location permission is denied. Confirm the full address before delivery submission. Map provider remains unselected. |
| Checkout summary and result | Before placing, show shop, products/variants/quantities, unit prices/subtotals, product total, pickup/delivery, delivery address when applicable, delivery fee, final payable, pay-at-pickup/delivery, customer name/verified mobile and Place Order. Success shows order number, Pending, and View My Order. |
| Customer tracking | Show order number/date, products/final amount and fulfilment details; provide WhatsApp and Call links. Approved labels are Pending, Confirmed, Preparing, Ready for Pickup, Out for Delivery, Completed and Cancelled. In-app tracking is primary; shopkeeper may send manual WhatsApp updates. These labels do not approve new backend states/transitions; mapping beyond existing states remains a technical design decision. |
| Storefront interaction and navigation | Mobile-first hybrid cream khata-paper background with subtle ruling/red margin, readable pastel product cards, clean spacing/shadows and shop branding. Bottom nav: Home (house), Categories (grid), My Orders (clipboard/list), Account (user); icon and text visible, active highlight, fixed on mobile with adequate page bottom spacing. |
| Storefront states | Empty cart with Continue Shopping; no products found with Clear Filters; skeleton loading cards; network Retry; out-of-stock label and disabled Add; understandable order failure with Retry; success with order number, Pending and View My Order. |

**Known requirement tension:** the approved cart ceiling references currently available stock shown to the customer, while exact stock quantity must not be exposed. Existing docs specify a non-numeric availability response and server validation but do not fully specify how the storefront can enforce the requested per-increment quantity ceiling without revealing a count. Keep this OPEN — USER DECISION REQUIRED; do not claim this tension is resolved.

## AD decisions

| ID | Status | Approved decision and scope | Limitation / verification |
|---|---|---|---|
| AD-1 | APPROVED | Option B idempotency. Implement full idempotency-key and payload-mismatch detection for counter sales and inventory adjustments. Same key + same payload returns HTTP 200 with the original result and `meta.duplicate_request = true`; same key + different payload returns HTTP 409 `DUPLICATE_REQUEST` where full tracking is implemented. Confirm, cancel and complete retain state-guarded replay behavior. | Lifecycle actions do not have full key/payload mismatch detection; retain and document this limitation. Exact persistence mechanism for request payload comparison is a technical design detail to verify. |
| AD-2 | APPROVED | Order and order-line writes go through RPC/database functions. Do not use the direct-write/trigger fallback. Re-plan M1/M2 to include required functions and views. | This is the AD-2 architecture decision; it is not product D2 (exact paise). |
| AD-3 | APPROVED | The complete AI processing step has a 15-second total budget, including the retry. | One retry maximum within the total budget; do not add retry time on top. |
| AD-4 | APPROVED | Create PRD v0.3 with an explicit change log and preserve v0.2 unchanged. | — |
| AD-5 | APPROVED | Keep-alive is manual for the MVP. No public health endpoint or security exception. | No cron-based health route. |
| AD-6 | APPROVED | `inventory_integrity` is a test-only check; do not build a separate UI/debug page for it. | Internal/test access only. |
| AD-7 | APPROVED | Use this hierarchy: (1) PRD v0.2: product requirements, business rules, workflows, acceptance criteria; (2) API specification: routes/request/response/status/error contracts; (3) database schema: tables/relationships/constraints/RLS/functions implementing PRD and API; (4) component architecture: UI interfaces/responsibilities matching API; (5) inventory sync: stock behavior consistent with PRD/schema; (6) security; (7) error handling matching API; (8) testing strategy derived from approved requirements; (9) development roadmap. UI and advisory documents remain subordinate; API contracts do not override PRD business rules. | After AD-4, v0.3 carries forward and amends the v0.2 product baseline; the hierarchy’s original label is retained here as approved. |
| AD-8 | APPROVED | `supabase/migrations/` is the canonical migration directory. | — |

## API additions A1–A6

| ID | Status | Approved decision and scope | Limitation / verification |
|---|---|---|---|
| A1 | APPROVED | Add `GET /api/me`, returning the authenticated user email and shop name/`last_reconciled_at`. A user with no shop receives `403 NO_SHOP`; the UI shows the no-shop state. | Keep `NO_SHOP` distinct from `UNAUTHORIZED`. |
| A2 | APPROVED | Add `meta.status_counts` to `GET /api/orders`. The low-stock count comes from the existing `GET /api/inventory?low_stock=true` contract. | JSON shape is specified in API §4.4. Count scope remains OPEN — USER APPROVAL REQUIRED; shop-wide is only a recommendation. |
| A3 | APPROVED | Add catalogue search via `q`, with aliases and `name_hi` in the catalogue contract. | Search fields and JSON shape are specified in API §4.5; generated type/schema parity still requires implementation review. |
| A4 | APPROVED | `GET /api/orders/:id` returns clarification options and question text along with order details. | JSON shape, nullability and empty-state behavior are specified in API §4.6; generated type/schema parity still requires implementation review. |
| A5 | APPROVED | `RESERVED_CONFLICT` includes `affected_orders` (P1). | — |
| A6 | APPROVED | Reject pagination for the MVP. Return all orders for now; revisit pagination after the MVP. | This is an approved rejection of pagination, not an unresolved approval. |

## PD defaults

The earlier approval explicitly says “Approve all six” and records `PD-1: OK` through `PD-6: OK`; it also notes that the fifth Catalogue tab is included on mobile. The per-ID labels/details were not expanded in the retrieved approval text.

| ID | Status | Recovered approval | Narrow verification needed |
|---|---|---|---|
| PD-1 | APPROVED | Accepted as part of the six approved PD defaults. | Verify which default in the earlier proposal maps to PD-1. |
| PD-2 | APPROVED | Accepted as part of the six approved PD defaults. | Verify which default in the earlier proposal maps to PD-2. |
| PD-3 | APPROVED | Accepted as part of the six approved PD defaults. | Verify which default in the earlier proposal maps to PD-3. |
| PD-4 | APPROVED | Accepted as part of the six approved PD defaults. | Verify which default in the earlier proposal maps to PD-4. |
| PD-5 | APPROVED | Accepted as part of the six approved PD defaults. The approved set includes the fifth Catalogue tab on mobile. | Verify whether PD-5 is the Catalogue-tab item; do not reopen the group approval. |
| PD-6 | APPROVED | Accepted as part of the six approved PD defaults. | Verify which default in the earlier proposal maps to PD-6. |

## Retained approvals referenced by the decision thread

- **API-D6 (separate older API label):** Confirm requires the expected order version. On confirm, perform idempotent/state replay before state/version validation so a retry after success returns the original result even if the caller's version is stale. Product D6 is owner approval for AI alias suggestions.
- **API-D10 (separate older API label):** `NO_SHOP` (403) and retryable `BUSY` (503) are approved in principle; verify technical mappings and response details during API/schema freeze. Product D10 is verified-email registration.
- **Q2:** Evaluate low stock against pre-reservation availability (`available <= threshold`); require acknowledgement before any reservation write.

## Remaining items, classified

### Approved decisions with narrow details to verify

- AD-1 storage mechanics now have a proposed `mutation_idempotency` contract and retention policy; implementation and migration review remain pending. The approved lifecycle state-guard limitation remains unchanged.
- AD-7: hierarchy names v0.2 as the baseline; v0.3 amends it under AD-4.
- A2 status-count scope remains open. A3 search fields are recovered in this task (product name, `name_hi`, variant label and aliases); exact response is now documented in API_SPECIFICATION.md. A4 exact response is documented there; review type compatibility before schema freeze.
- PD-1–PD-6: all six are APPROVED. The prior approval confirms the fifth Catalogue tab on mobile; recover the exact per-ID mapping if needed, without reopening the approvals.
- API-D10: `NO_SHOP` and `BUSY` SQLSTATE/HTTP mappings and retry guidance. This is separate from product D10.

### Product decisions recovered from prior discussions

The exact scope for D1–D43 has been recovered from prior OrderPilot decision discussions. D23's later user choice (“none”) explicitly replaces the earlier trusted-customer credit approval. Do not use legacy `DATABASE_SCHEMA.md` proposal/Q labels as decision IDs or independent evidence of approval. D44 is recorded separately above.

### Requires technical verification

- Legacy `DATABASE_SCHEMA.md` proposal/Q IDs (separate from product D1–D44): do not map by number. Retain only technical proposals that implement approved requirements; classify remaining choices as technical design or genuinely undecided.
- D7 indexes/TRUNCATE protection and SECURITY.md privilege/RLS recommendations: validate grants, impact on seed/test resets, and whether the hardening fits without changing the approved product policy.
- AD-1 request-payload fingerprint storage; AD-3 proof the one retry fits within the 15-second total AI budget.
- API A2 count scope is open; A3/A4 response shapes and field nullability are documented in `API_SPECIFICATION.md` §§4.4–4.6. Review generated Zod/type definitions during implementation.
- SECURITY.md: Supabase JWT validation, Next.js 16 session refresh entry point, `@supabase/ssr` cookie defaults, default privileges, CSRF/Origin guidance, and SQL test method.
- API_SPECIFICATION.md route `params` typing against the installed Next.js version.
- Inventory adjustments: D40 list and D39 batch/one-time reversal behavior remain OPEN — USER APPROVAL REQUIRED. Proposed reason storage, direct ledger link, route and no-op replay mechanics are documented; not implemented.
- Confirmed-order edits: D21's confirmed-item price retention, quantity-only behavior, no catalogue repricing, new-item pricing, explicit owner override and audit-history requirements are approved. Keep D3's counter-sale price override decision separate. Do not infer a price rule for replacing a variant.
- CSV/Excel import: approved MVP requirements are template download, validation/preview, duplicate and invalid row highlighting, explicit owner confirmation, and atomic all-or-nothing commit. Template columns, duplicate resolution policy, Excel variants and row-level schema remain undecided.
- D44 and its approved storefront specifications: manual paste/share with AI draft and public storefront are both MVP channels; OTP, account sections, product discovery/content, cart/checkout, delivery address, tracking labels, visual direction and UI states are specified above. Slug lifecycle, duplicate submission, privacy notice/data handling and abuse controls remain open. The stock disclosure/quantity-ceiling conflict is OPEN — USER DECISION REQUIRED; mapping labels to existing backend states is a technical decision. WhatsApp Business API remains future scope.
- API-D10 technical default is a 3-second PostgreSQL lock timeout mapped from `55P03` to retryable 503 `BUSY`; implementation behavior remains unverified.
- TESTING_STRATEGY.md `pg_trgm` availability and target Android Web Speech API support; manual counter sale remains the speech fallback. Also verify which approved PD default sets the AI evaluation dataset.
- Deployment/vendor research marked `[VERIFY]`/`[UNVERIFIED]`: model quality/strict schema enforcement, rate limits/credits/latency/data policy, Vercel/Supabase plan behavior, and vendor cost figures.
- `DATABASE_SCHEMA.md` legacy Q1–Q12 and `[PROPOSED]` tags require crosswalk against D1–D44; matching numbers are coincidental and do not constitute decision mapping.

## Proposed technical defaults (not product approvals)

These defaults complete implementation-facing mechanics without changing D1–D44, AD-1, or A1–A6. D44 labels are presentation requirements only; map them onto existing backend states without adding transitions. The conflict between the displayed-availability quantity ceiling and the no-exact-stock rule remains OPEN — USER DECISION REQUIRED. D44 storefront behaviors listed as approved above are product requirements; only their technical implementation details remain proposals. They are proposed for review and are not approved product requirements until accepted. Where a proposal touches a user-visible/business choice, the OPEN list below controls.

| Topic | Proposed technical default | Status |
|---|---|---|
| Confirmed-order edits (D21) | Approved: preserve original price on existing confirmed items, including quantity edits; never silently reprice after catalogue changes; use current catalogue price for newly added items; allow explicit owner price override; preserve immutable audit history for every edit/override. Technical proposal: store before/after values, actor, timestamp, version and override marker in an append-only edit event written atomically with order/stock changes. Lock order, check version, then affected inventory in ascending variant ID; apply reservation/ledger, line/subtotal/version and audit updates in one transaction. | Product rules APPROVED. Event-table shape and line-total rounding are technical details to review; variant replacement pricing is unspecified and must not be inferred. |
| Adjustment reason encoding (D36/D40) | Store an explicit reason kind plus stable predefined reason code or trimmed custom text; reject missing/blank reason. Candidate predefined codes: `count_correction`, `damaged`, `lost`, `found`. | Encoding is PROPOSED technical default; list is OPEN — USER APPROVAL REQUIRED. |
| Reversal linkage (D39) | Add nullable self-reference from reversal ledger row to source adjustment ledger row, unique on the source reference. Reverse one complete original adjustment batch atomically, each affected line exactly once; reject reversal of reversals/already reversed rows. If inverse quantity would violate `reserved <= on_hand`, reject whole reversal with `RESERVED_CONFLICT`. | PROPOSED technical default; endpoint/batch granularity and one-time rule are OPEN — USER APPROVAL REQUIRED. |
| AD-1 idempotency | Proposed table keyed by `(shop_id, operation, idempotency_key)`, SHA-256 of versioned canonical validated request, HTTP status and response JSON. Retain indefinitely (no expiry/cleanup); row and business write commit in one transaction. Concurrent duplicate waits on unique key then replays or returns 409. | PROPOSED technical default; AD-1 approved behavior is unchanged; storage implementation is subject to schema review. |
| API-D10 lock timeout | Set a bounded PostgreSQL `lock_timeout` of 3 seconds for stock functions; map SQLSTATE `55P03` to retryable HTTP 503 `BUSY`, with transaction rollback. | PROPOSED technical default, not runtime verified. |
| A2 `status_counts` | Always return integer counts for every order status in one shop; counts are shop-wide and independent of optional list `status` filter. Empty shop returns zero for every status. | JSON contract documented; count scope is OPEN — USER APPROVAL REQUIRED; shop-wide is the recommendation. |
| A3 catalogue search | Match trimmed `q` against product `name`, nullable `name_hi`, variant label and owner-approved aliases using the shared normalized search function; empty/whitespace `q` returns all active catalogue rows. | PROPOSED contract detail; approved search fields are respected. |
| A4 clarification detail | Return a `clarifications` array with one entry per unresolved line, each containing item ID, question text, reason and DB-generated candidate options. No unresolved lines means `[]`. | Proposed exact response contract in API specification; confirm with schema/API review. |
| Public duplicate submission | None selected. This mechanism is separate from AD-1. | Duplicate-submit UX and deduplication policy remain OPEN — USER APPROVAL REQUIRED. |
| D44 stock visibility and cart quantity ceiling | The storefront quantity ceiling refers to currently available stock shown to the customer, while the established storefront rule prohibits exposing exact stock quantities. | These approved requirements conflict as written. OPEN — USER DECISION REQUIRED; no disclosure or quantity-cap behavior is selected. |

## OPEN — USER APPROVAL REQUIRED

The items below remain undecided product choices or contract details; recommendations are not approvals. D21 pricing and edit-audit requirements and the additional D44 storefront requirements in the table above are approved. Items explicitly described as technical decisions are not requests for product approval.

| Choice | Impact | Recommended MVP default |
|---|---|---|
| Confirmed-order edit operation scope | Determines which edit actions are exposed beyond the approved pricing rules. | Keep edits within the documented add/update/clarify operations, subject to status and version checks; do not infer price behavior for variant replacement. |
| Predefined adjustment reason list | Changes owner UI vocabulary and reporting categories. | `count_correction`, `damaged`, `lost`, `found`; custom text remains available. |
| Reversal behavior | Determines whether a whole batch or a single line can be reversed and whether reversal is one-time. | Reverse the full original batch once, atomically, with a direct ledger reference. |
| A2 count scope | Changes whether status counts move when a list filter is selected. | Shop-wide counts, unaffected by `status` filter. |
| Public slug lifecycle | Affects URL stability, naming/privacy and link breakage. | OPEN — USER APPROVAL REQUIRED; no lifecycle recommendation is promoted to a requirement. |
| Public abuse controls | Affects customer access, spam/DoS protection and operating cost. | Provider, thresholds, rate limits and request caps remain OPEN — USER APPROVAL REQUIRED. |
| Public duplicate submission UX | Determines whether a retry is acknowledged as the original or treated as another order. | OPEN — USER APPROVAL REQUIRED; AD-1 does not apply automatically. |
| Customer privacy notice and data handling | Public checkout and OTP create personal data; order history retention is approved indefinitely, but privacy notice and retention/handling of account, OTP/session and other customer data remain open. | Minimize data, disclose shopkeeper access, avoid marketing use; preserve order history indefinitely under D31. |
| Import template/duplicate behavior | Determines accepted columns, validation and how highlighted duplicate entries are resolved. | Freeze a versioned CSV/XLSX header; any invalid row or duplicate collision blocks full commit; owner corrects and uploads again; no merge/overwrite/deduplication. |

## Cross-document audit

| Requirement | Result | Note |
|---|---|---|
| PRD recovery | Verified | `PRD.md` restored from HEAD; `PRD_v0.2.md` matches the same original content; `PRD_v0_3.md` remains separate. |
| AD/A/PD approval statuses | Recorded | All 20 are APPROVED; only specifically listed mapping/technical details remain to verify. |
| `supabase/migrations/` | Pass | Canonical path in active docs. |
| `affected_orders` | Pass | Both stock-conflict details use the field. |
| `meta.duplicate_request` | Pass | Successful replay marker; `DUPLICATE_REQUEST` is reserved for a key/payload mismatch. |
| MVP pagination | Pass | A6 rejected for MVP; return all orders. |
| Keep-alive | Pass | Manual; no public health endpoint or cron route. |
| Low-stock | Pass | Check and acknowledgement precede reservation writes. |
| Versions | Pass | Item edits, confirmed-order edits, and confirm carry expected order version; replay is checked before stale-version rejection. |
| API additions A1–A4 | Pass | Contracts include the approved routes/fields; only listed response details require verification. |
| AD-2/RPC architecture | Pass | Schema and roadmap specify RPC-only order/order-item writes and the required function workload. |
| AD-6 integrity UI | Pass | No separate UI/debug page; tests/internal validation only. |
| D39–D43 inventory adjustment | Applied | Reversal, mandatory predefined/custom reason, counted-stock input, MVP bulk, and atomic all-or-nothing semantics are reflected in the docs. |
| D1–D44 exact scope | Recovered | Exact product scope is listed above from the prior decision discussions; D23 records the later explicit correction. |
