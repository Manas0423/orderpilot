# OrderPilot — Product Requirements Document (PRD) v0.3

**Version:** 0.3 (Hackathon MVP, documentation contract) | **Date:** 12 Dec 2026 | **Team:** 2 developers | **Timeline:** 48 hours
**Supersedes:** v0.2. It preserves the v0.2 requirements and adds the v0.2-to-v0.3 documentation decisions in Section 25.

**Legend:** `[VERIFIED]` = confirmed in official docs (linked). `[ASSUMPTION]` = not verified. `[TEST]` = must be proven by a proof-of-concept during implementation. **P0** = mandatory MVP. **P1** = only after all P0 acceptance criteria pass. **FUTURE** = out of scope.

**Output map (as requested):** Output 1 = this whole PRD. Output 2 = Section 23. Output 3 = Section 10. Output 4 = Section 11. Output 5 = Section 20. Output 6 = Section 21.

---

## 1. Executive Summary
OrderPilot turns unstructured customer messages (Hindi, Hinglish, English) into verified, shopkeeper-approved orders, and keeps one inventory ledger for online orders and counter sales.

**Core principle:** AI understands language. The database controls products, variants, prices, and stock. The shopkeeper makes the final approval decision.

**P0 workflows:** (1) shopkeeper pastes/shares a customer's WhatsApp or other message -> AI extracts a structured draft -> deterministic matcher maps it to the shop catalogue -> shopkeeper reviews and confirms -> stock is **reserved** atomically; (2) customer uses a shop-specific public catalogue, cart and checkout to submit an order to the shopkeeper dashboard -> shopkeeper reviews and confirms -> stock is **reserved** atomically. Neither channel reserves stock before owner confirmation. WhatsApp Business API automation is FUTURE. Counter sales deduct stock immediately.

OrderPilot does **not** know about counter sales that are never recorded. Its stock figure is "recorded stock", not guaranteed physical stock (see 12.4).

## 2. Problem Statement
Kirana orders often arrive as free-text chat messages (e.g. "bhaiya 2 kg atta aur ek Amul butter bhej do"). Shopkeepers must interpret mixed-language text by hand, check stock from memory, ask follow-up questions when the brand or size is unclear, and avoid selling the same stock twice to an online customer and a counter customer.

**[ASSUMPTION]** These pain points are based on general domain knowledge, not interviews. During the hackathon, have 2-3 shopkeepers try the demo.

Existing WhatsApp-ordering tools for Indian shops exist (e.g. [VyaparBot](https://vyaparbot.com/), [QuickKirana](https://www.quickkirana.store/)). They were not evaluated. No competitor or market-size claims are made in this document.

## 3. Product Vision
Every small retailer can handle online and in-store sales from one honest stock count, without retyping orders.

| Horizon | Outcome |
|---|---|
| MVP (48h) | Both D44 customer order channels; catalogue/cart/checkout; CSV/Excel catalogue and inventory import; manual counter sale; manual payment recording; receipt; bulk counted-stock adjustment and reversal |
| P1 MVP (after P0 gate) | Voice counter sale, reconciliation, confidence badges |
| FUTURE | Automatic WhatsApp Business API integration, payment gateway/online collection, GST invoicing, barcode, multi-store, true offline-first, analytics |

## 4. Target Users and Personas
All `[ASSUMPTION]`, unvalidated.

| Persona | Description | Key needs |
|---|---|---|
| Ramesh, kirana owner | Runs a small shop alone, mainly Hindi, smartphone | Speed, little typing, trustworthy stock numbers |
| Sunita, local grocery retailer | Mid-size store, 1-2 helpers | Clear order queue, no overselling |
| Amit, online order operator | Handles order messages for a shop | Fast parsing, clear clarification handling |

MVP has one account per shop: the **owner**. Employee invitations, staff roles, and shared logins are out of scope (D19).

## 5. User Journeys
**J1: Customer message order (P0)**
1. Operator pastes the message. The system redacts phone numbers, calls AI, validates JSON, matches items against the DB.
2. Each line shows one of: matched, needs clarification, not found, or skipped (conditional item unavailable).
3. For ambiguous lines the UI shows DB-generated options (variant label + price + availability). The operator picks one, or copies the question text to send to the customer.
4. When all required lines are resolved the order is `pending_approval`. The operator reviews stock and prices and presses **Confirm**. Stock is reserved.
5. When the goods are handed over, the operator presses **Complete**. Stock is consumed. If the customer backs out, **Cancel** releases the reservation.

**J1b: Customer online order (P0, D44).** Customer opens the shop-specific storefront, verifies name and mobile by OTP if not already signed in, browses the shop-branded catalogue, chooses pickup or configured home delivery, and submits a cart. The order appears as Pending (`pending_approval`) in the shopkeeper dashboard. No stock is reserved until the owner confirms. See §8.10 for approved storefront requirements. Storefront slug lifecycle, duplicate-submit UX, privacy/data handling and abuse controls remain OPEN — USER APPROVAL REQUIRED; mapping the approved intermediate customer-facing labels onto existing backend states remains an OPEN technical decision.

**J2: Manual counter sale (P0).** Search product -> choose variant -> quantity -> Record sale. Stock is deducted immediately. No AI.

**J3: Voice counter sale (P1).** Speak -> transcript (editable) -> same parse and match pipeline -> confirmation screen -> same function as J2.

**J4: Inventory adjustment (MVP required).** Select one or more variants, enter actual counted stock and a mandatory predefined or custom reason; the system calculates the difference and records append-only adjustment history. The owner can reverse an adjustment with an opposite entry; bulk submission is atomic (D36–D43).

**J5: Reconciliation (P1).** Enter physical counts -> system shows differences and conflicts with reservations -> operator resolves conflicts -> commit.

## 6. Functional Requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-1 | Paste message text (Hindi, Hinglish, English). Redact phone numbers before AI | P0 |
| FR-2 | AI extraction to strict JSON incl. quantity, unit, brand/size hint, condition. Zod-validated | P0 |
| FR-3 | Deterministic catalogue matching (aliases, normalisation) | P0 |
| FR-4 | Variant ambiguity detection | P0 |
| FR-5 | Clarification options generated from DB (never by AI) | P0 |
| FR-6 | Quantity/unit normalisation and pack matching per Section 8.3 | P0 |
| FR-7 | Conditional items ("agar available ho toh") per Section 8.4 | P0 |
| FR-8 | Inventory lookup (available = on_hand - reserved) | P0 |
| FR-9 | Order review dashboard: list, detail, edit lines, confirm, reject, cancel, complete | P0 |
| FR-10 | Atomic reserve/release/complete via DB functions + ledger | P0 |
| FR-11 | Manual quick counter sale | P0 |
| FR-12 | Shop isolation (RLS + composite FKs + server checks) | P0 |
| FR-13 | Safe retries on stock-changing requests; AD-1 full key/payload mismatch detection for counter sales and adjustments, state-guarded replay for confirm/cancel/complete | P0 |
| FR-14 | Open registration; email verification before dashboard; email/password login; each registration securely creates own shop; password recovery by email link and OTP | P0 |
| FR-15 | Dashboard-only low-stock warning using owner-set per-variant `low_stock_threshold`; no push notification or automatic threshold | P0 |
| FR-16 | Show `last_stock_verified_at` per variant (or "never") | P0 |
| FR-17 | Clarification by customer reply text (`reply_text`) | P1 |
| FR-18 | Voice counter sale | P1 |
| FR-19 | Single and bulk counted-stock adjustment, mandatory predefined/custom reason, and reversal | P1 MVP |
| FR-20 | Stock reconciliation with reservation-conflict handling | P1 |
| FR-21 | Stock confidence badges (verified / stale / unverified) | P1 |
| FR-22 | Automatic WhatsApp Business API/notifications, payment gateway/online collection, GST, delivery logistics/tracking service, barcode, multi-store, offline-first, analytics | FUTURE |
| FR-23 | Shop-branded public catalogue/cart/checkout; customer name/mobile OTP authentication; configured pickup/delivery and delivery charge; pending owner order; reserve only after confirmation; customer tracking/history/reorder (D44). Remaining open items are in §21. | P0 |
| FR-24 | Downloadable CSV/Excel catalogue/inventory template, validation and preview, duplicate/invalid row highlighting, explicit owner confirmation, atomic all-or-nothing import (approved MVP scope) | P0 |
| FR-25 | Manual full-payment status, amount and method recording for Cash, UPI, Card or Other; no partial payment/credit or gateway (D22–D24) | P0 |
| FR-26 | Basic customer records and name/phone search, unique phone per shop, archive/restore and order history (D25–D31) | P1 MVP |
| FR-27 | On-screen and downloadable/shareable PDF receipts; no GST invoice (D32–D33) | P1 MVP |
| FR-28 | Dashboard-only low-stock warnings using per-variant owner-set threshold (D34–D35) | P0 |
| FR-29 | Customer storefront search/filter/sort, product detail and photos, persistent multi-item cart, authoritative checkout, saved addresses, customer order history/tracking and the five approved account sections (D44) | P0 |
| FR-30 | Exclude reviews/ratings and popularity sorting from MVP | FUTURE |

## 7. Non-Functional Requirements
| Area | Requirement |
|---|---|
| Performance | Parse (AI + match) shown within 10 s median `[ASSUMPTION target, measure in POC]`. AI processing budget 15 s total, including retry |
| Reliability | AI failure never blocks the shop: manual order builder is the fallback. Stock logic never depends on AI |
| Consistency | Every stock change = one DB function = one transaction = inventory update + ledger rows |
| Connectivity | Requires internet. **No-Internet Mode is out of scope** (see 8.8). The UI shows a clear "no connection" banner and does not queue writes |
| Usability | Mobile-first (375 px), large tap targets, Hindi + English static labels |
| Maintainability | One Next.js app, shared Zod schemas, no extra services |
| Observability | Every AI call logged in `ai_extractions` (status, latency, validated output) |

## 8. Detailed Feature Specifications

### 8.1 AI Order Extraction (P0)
- Input: redacted message string, max 1,000 characters `[ASSUMPTION]`.
- AI returns only what the customer wrote. It never returns product IDs, prices, stock, or availability.
- Output schema (Zod, shared in `/lib/schemas/extraction.ts`):
```json
{
  "language": "hi | hinglish | en | unknown",
  "items": [
    {
      "raw_text": "agar sugar available hai toh 1 kg bhi add kar dena",
      "product_phrase": "sugar",
      "quantity": 1,
      "quantity_text": "1",
      "unit": "kg",
      "brand_hint": null,
      "size_hint": null,
      "condition": "only_if_available"
    }
  ],
  "unparsed_text": ""
}
```
- `unit` enum: `kg | g | l | ml | pc | packet | dozen | null`. `condition` enum: `none | only_if_available`. `quantity` may be null when not stated or vague ("thoda sa"). `size_hint` carries relative words as text ("bada", "chhota", "family pack"); the AI does not convert them to numbers.
- On invalid JSON or schema failure: retry once within a 15-second total AI-processing budget (including retry), then return `EXTRACTION_FAILED` and show the manual builder. The failure is logged.

### 8.2 Catalogue Matching and Ambiguity (P0)
1. Normalise the phrase: lowercase, strip punctuation, map known Hindi/Devanagari/Hinglish spellings via `product_aliases.alias_norm`.
2. Candidate products = exact alias match, then trigram similarity (`pg_trgm`, `[TEST]` availability) above a threshold (default 0.5 `[ASSUMPTION]`). If `pg_trgm` is unavailable, use `ILIKE` only.
3. Narrow candidates with `brand_hint` (match `products.brand`) and then by quantity/size rules (8.3).
4. Result per item: `resolved` (exactly one variant and quantity convertible), `ambiguous` (more than one variant, or quantity cannot be safely converted), `not_found` (no candidates).
5. Only **active** variants are candidates. The matcher never creates a product, variant, or price.

### 8.3 Quantities, Units and Pack Matching (P0)
**Dimensions.** Every variant has a `dimension`: `mass` (g, kg), `volume` (ml, l), or `count` (pc).

**Unit normalisation table** (applied to AI output and to common spellings):
| Input (examples) | Normalised |
|---|---|
| kg, kilo, kilogram, Devanagari spellings | `kg` (mass, 1000 g) |
| g, gm, gram | `g` |
| l, ltr, litre, liter | `l` (volume, 1000 ml) |
| ml | `ml` |
| pc, piece, nag | `pc` (count) |
| packet, pkt, pack | `packet` (count of packs) |
| dozen, darjan | `dozen` (= 12 count) |
Quantity words: aadha/half = 0.5, dedh = 1.5, dhai = 2.5, paav = 0.25 kg `[ASSUMPTION regional usage]`. "aadha dozen" = 6.

**Variant model.** `sell_mode = packaged` (sold as sealed packs; stock = number of packs) or `loose` (sold by weight/volume; stock = kg or l, decimals allowed). Packaged variants store `pack_size_base` in base units (g, ml, or pc). Example: 1 kg atta pack = 1000.

**Matching rules (deterministic):**
| Request | Variant type | Behaviour |
|---|---|---|
| Measure unit in same dimension, e.g. "1 litre oil" | Packaged | Auto-resolve only if requested measure equals one variant's `pack_size_base` exactly (quantity = 1 pack). If requested measure is a multiple of a pack (e.g. "2 kg atta" with only 1 kg and 5 kg packs), **ask** unless the product has `allow_pack_multiples = true` (default false). Then the 2 x 1 kg option is offered as a DB-built choice |
| Measure unit in same dimension | Loose | Convert to stock unit (g to kg, ml to l). Resolve directly |
| Count unit ("2 packet milk", "aadha dozen biscuit") | Packaged | Quantity = number of packs (dozen = 12, half dozen = 6). If the product has several pack sizes, ask which |
| Count unit | Loose (kg/l) | Not convertible. Ask |
| Measure unit in a different dimension (e.g. kg of a litre item) | Any | Ask. Never convert |
| Relative size only ("tel ka bada packet") | Any | Always ask, listing the product's active variants. Never guess a size |
| No quantity or vague quantity | Any | Ask the operator to enter quantity |
| Non-integer pack count for a packaged variant (e.g. 1.5 packs) | Packaged | Ask or reject. Packs are whole numbers |

2 kg never silently becomes two 1 kg packs. A full unit-conversion engine is out of scope: only same-dimension g/kg and ml/l conversion plus the table above.

### 8.4 Conditional Requests (P0)
For `condition = only_if_available`:
1. Match the item as normal (8.2-8.3).
2. If a unique variant resolves and `available >= quantity`: include the line, flagged `conditional`.
3. If it resolves but `available < quantity`, or no active variant has stock: set `resolution = skipped_unavailable`. This does **not** block the order. The UI shows "Skipped: not available".
4. If ambiguous: ask for clarification **only if** at least one candidate variant currently has stock. If none has stock, skip without asking.
5. If `not_found`: skip silently with a visible note (it cannot be fulfilled).
6. Availability is computed by the DB at parse time and re-checked inside the confirm function. If a conditional line is no longer available at confirmation it is skipped (not an error). Required lines that fail cause the entire confirmation to fail (12.3).
7. The AI is never asked whether something is available.

### 8.5 Clarification (P0 selections, P1 reply text)
- Options are rows from the DB: variant label, price, availability. The question text is a template: "Amul Butter kaunsa chahiye? 1) 100 g - Rs X 2) 500 g - Rs Y".
- The operator selects an option (P0). The system updates the line to `resolved`.
- P1: pasting the customer's reply (`reply_text`) re-runs AI on that reply only to pick among the existing option numbers/labels. The result must be one of the provided option IDs, otherwise it is ignored.
- AI never creates options or prices.

### 8.6 Order Lifecycle (P0)
Statuses: `draft`, `needs_clarification`, `pending_approval`, `confirmed`, `rejected`, `cancelled`, `completed`.

| From | To | Trigger | Stock effect |
|---|---|---|---|
| (new) | draft | Message pasted, parse running or AI failed (manual builder) | None |
| draft | needs_clarification | Parse finished, any required line ambiguous/not_found | None |
| draft | pending_approval | Parse finished, all required lines resolved | None |
| needs_clarification | pending_approval | All required lines resolved | None |
| pending_approval | needs_clarification | A line was edited and became unresolved | None |
| pending_approval | confirmed | Operator confirms | **reserved += qty** per variant (ledger `reserve`) |
| draft / needs_clarification / pending_approval | rejected | Owner declines | None (nothing was reserved) |
| draft / needs_clarification / pending_approval | cancelled | Customer withdraws before confirmation | None |
| confirmed | cancelled | Operator cancels | **reserved -= qty** (ledger `release`) |
| confirmed | completed | Goods handed over | **on_hand -= qty and reserved -= qty** (ledger `complete_sale`) |
`rejected`, `cancelled`, and `completed` are terminal. A confirmed order may remain `confirmed` after an owner edit; its version and any affected reservations update atomically (D21). Other invalid transitions return `INVALID_STATE`.

**Decision: reserve at confirmation, deduct at completion.** Reserving at confirm makes the stock unavailable to other orders and counter sales immediately, while the physical goods are still on the shelf until handed over. Deducting immediately would make cancellation a "stock return", which is harder to reason about and to audit. Counter sales are completed on the spot, so they deduct directly.

**Editing rules (D21):** the owner may edit an order in `draft`, `needs_clarification`, `pending_approval`, or `confirmed`. A confirmed-order edit rechecks stock and adjusts reservations in the same transaction; if the edit cannot be reserved, no order, inventory, or ledger changes are committed. Every edit requires the expected order version. Completed, cancelled, and rejected orders cannot be edited. For confirmed items, retain the existing unit price; quantity-only edits do not change that price; catalogue price changes never reprice an existing confirmed order; newly added items use the current catalogue price at add time; the owner may explicitly override an item price. Record an immutable audit event for every order edit and price override, including before/after values, actor, time and order version. The audit event commits atomically with the order edit; for confirmed orders it commits with stock/reservation changes as well. Do not infer pricing for replacing an existing variant. See API §4.1 and schema §3.13.

**Line-total calculation (technical detail):** line total = quantity × integer `unit_price_paise`, rounded half-up to the nearest paise per line; subtotal is the sum of rounded line totals. This rounding convention is not a separate approved product decision; validate implementation against D2 exact-paise behavior and do not round to whole rupees.

### 8.7 Inventory Model and Ledger (P0)
- `available = on_hand - reserved`.
- `inventory.on_hand` and `inventory.reserved` change only through DB functions that insert ledger rows in the same transaction. Section 10 defines the ledger and the integrity guarantees.

### 8.8 Counter Sale vs No-Internet Mode (terminology)
- **Counter Sale:** a physical in-store sale recorded in the central inventory (manual P0, voice P1). API: `/api/counter-sales`.
- **No-Internet Mode:** the app working without connectivity. **Out of scope** (FUTURE). Counter sales require a connection. If the connection fails, the sale is not recorded and the UI says so. There is no local queue, so the shopkeeper must record it later or reconcile.
- "Offline sale" is no longer used anywhere in this PRD.

### 8.9 Stock Confidence and Reconciliation (P0 display, P1 workflow)
Detail in 12.5 and 12.6. P0 shows `last_stock_verified_at` and low-stock warnings. P1 adds reconciliation and badges.

### 8.10 Customer ordering channels (P0, D44)
- **Manual message import:** shopkeeper manually pastes or shares a customer WhatsApp or other message. AI extracts only a structured draft; the shopkeeper reviews, resolves and confirms it. No automatic WhatsApp message access is included.
- **Store identity/design:** every shop has its own public storefront using shop name, logo and colours. Use a restrained khata/notebook-paper and modern highlighted-card hybrid; avoid decoration that harms readability.
- **Customer authentication:** no guest checkout. Require customer name and mobile verified by OTP before order submission. Keep the customer signed in until logout or secure session expiry; do not require OTP every time the shop link opens. This storefront requirement does not change optional customer details on owner-recorded counter/walk-in orders under D25/D26.
- **Catalogue/cart:** show out-of-stock products with an Out of Stock label and disabled Add; no Notify Me; one card per product with a variant/size selector; do not expose exact stock counts. Enforce requested quantities against current availability server-side at checkout and revalidate at owner confirmation. Returning non-numeric availability does not fully specify how the client quantity ceiling works; see the open product decision in §21.
- **Fulfillment/payment:** allow pickup and home delivery subject to shopkeeper configuration. Pickup has no delivery charge. The owner configures delivery charges and the storefront shows the charge before submission. Delivery requires full address and a map pin; customers can manually select/adjust the pin if location permission is denied. No mapping provider or paid API is selected. Customer pays the shopkeeper at pickup/delivery; no online collection. Owner manually records full Cash, UPI, Card or Other payment only (D23/D24).
- **Lifecycle/contact:** public orders enter existing `pending_approval`, shown to customers as Pending; no stock is reserved at submission. Only owner confirmation runs current stock validation, versioning, reservation and audit behavior. Customer cancellation is permitted only while pending; after confirmation only the shopkeeper can cancel under D20. Do not add backend states. Provide ordinary shop-specific WhatsApp and Call links. In-app order tracking is primary; shopkeeper-initiated WhatsApp updates are allowed, automated Business API messages remain FUTURE.
- **History/reorder:** customers can see complete order history indefinitely. My Orders includes Reorder; it uses current catalogue prices/current availability, clearly marks unavailable items and never silently adds them. Reorder creates an independent Pending order and follows normal checkout/confirmation.
- Both order channels remain shop-scoped. Public catalogue data is allow-listed; customer orders/history require a verified customer session and are visible only to that customer and the shop owner. Automatic WhatsApp Business API integration remains FUTURE.
- Search by product name, brand and category; category filter; availability filter `All Products` / `In Stock`; sort by price ascending/descending or name A–Z. Popularity sorting and reviews/ratings are excluded from MVP (possible future scope). One product card per product with variant/size selector. Product name is mandatory; short description, brand and category optional. Shopkeeper may upload product photos; optimize/compress them and show an attractive placeholder if absent. Product detail shows description, variants, prices and availability.
- Customer account has exactly My Orders, Saved Addresses, My Profile, Help & Support and Logout. Customer may select a saved address or add one with house/flat, street, area, city, landmark and PIN, plus map pin; manual address/pin selection and adjustment must work when location permission is denied. Confirm the full delivery address before placing the order. Map provider remains unselected.
- Cart supports multiple products, plus/minus quantity and removal; show item subtotals, product total and separate delivery charge (pickup zero). Persist across refreshes and browser restarts until placement or clearing. Before checkout, show shop name; products/variants/quantities; unit prices/subtotals; product total; pickup/delivery; delivery address when needed; fee; final payable; pay-at-pickup/delivery; verified customer name/mobile; Place Order. Success shows order number, Pending and View My Order.
- Order tracking shows order number/date, products/final amount and pickup/delivery details, with ordinary WhatsApp and Call options. Approved customer-facing labels are Pending, Confirmed, Preparing, Ready for Pickup, Out for Delivery, Completed and Cancelled. In-app tracking is primary; owner may send manual WhatsApp updates. Labels do not approve backend transitions; mapping intermediate labels onto the existing state machine is an OPEN technical decision.
- Storefront visual direction is mobile-first cream khata/notebook paper with subtle ruling/red margin details, readable pastel product cards, clean spacing/shadows and shop branding. Mobile bottom nav: Home (house), Categories (grid), My Orders (clipboard/list), Account (user); visible icons and text, active highlight, fixed bottom placement and enough content padding.
- States: empty cart/Continue Shopping; no results/Clear Filters; skeleton cards; network error/Retry; out-of-stock label/disabled Add; understandable order failure/Retry; success/order number/Pending/View My Order.
- Revalidate live catalogue prices and stock before checkout; never trust client state. Server is authoritative. Customer quantity cannot exceed current availability, while exact stock must not be exposed: the conflict between the quantity ceiling based on storefront availability and the no-exact-stock rule is OPEN — USER DECISION REQUIRED; server pass/fail validation alone does not define the client-side quantity ceiling.

### 8.11 CSV/Excel catalogue and inventory import (MVP required)
- Owner can download a CSV/Excel import template, upload a populated file, and review a validation preview before committing.
- Preview highlights invalid and duplicate rows. The owner must explicitly confirm the import.
- Commit is atomic: every accepted row is written together or none are; any validation/commit failure means no partial import.
- The exact template columns, supported Excel file variants and duplicate-row resolution policy are not specified by the approved decision and remain open for contract design. Do not silently skip invalid rows or partially import valid rows.

## 9. AI Workflow and Architecture

### 9.1 Adaption AI: verified, unverified, to test
**Verified from official docs:**
- REST endpoint for OpenAI-compatible chat completions: `POST https://api.prod.adaptionlabs.ai/api/v1/chat/completions`, authenticated with `Authorization: Bearer $ADAPTION_API_KEY` ([Create a chat completion](https://docs.adaptionlabs.ai/api/resources/chat/subresources/completions/methods/create/)).
- That endpoint supports streaming, function tools, structured output, and image/file input. `model` is an ID from `GET /models`. `response_format.type` can be `text`, `json_object` or `json_schema`; `json_schema` takes `name`, `description`, `schema`, `strict`. `max_completion_tokens` limits output ([same page](https://docs.adaptionlabs.ai/api/resources/chat/subresources/completions/methods/create/)).
- A Responses API also exists: `POST /api/v1/responses` ([Generate a model response](https://docs.adaptionlabs.ai/api/resources/responses/methods/create/)). The official quickstart uses the Python SDK (`pip install adaption`, version 0.16.0 or later) and an API key created under Settings > API keys, exported as `ADAPTION_API_KEY` ([Quickstart](https://docs.adaptionlabs.ai/inference-stacks/quickstart/)).
- Hosted model IDs listed in the docs: `gemma-4-31b-it`, `glm-5.2`, `qwen3.5-397b`, `gemma-4-26b-a4b-it`, `qwen3.8-27b`, `deepseek-v4-flash`, `glm-5.3-flash`, `nemotron-SEA-LION-v4.8-120b-a12b`, `qwen-SEA-LION-v5-397b-a17b-plus`. Pricing is in **credits per 1M tokens** (for example `deepseek-v4-flash`: 0.045 input, 0.14 output; `qwen3.5-397b`: 0.55 input, 3.50 output) and context lengths range from 131,072 to 1,048,576 tokens ([Models](https://docs.adaptionlabs.ai/inference-stacks/models/)).
- Credits do not expire; monthly credits are added on top of the balance ([FAQ](https://docs.adaptionlabs.ai/resources/faq/)).

**Integration choice:** call the REST chat completions endpoint with `fetch` from a Next.js API route (server-side only). The official SDK shown in the docs is Python, so it is not used. `[ASSUMPTION]` that REST from Node works exactly as the curl example shows; the POC (9.2) proves it.

**Unverified (must not be treated as fact):**
- Accuracy on Hindi, Hinglish and Devanagari order text for each model. (The SEA-LION-named models target Southeast Asian languages; their Hindi quality is unknown.)
- Whether `strict` JSON schema is actually enforced for each model, and the behaviour when the model ignores it.
- Rate limits, concurrency limits, and free hackathon credits.
- Conversion of credits to money, and whether a new account has enough credits for the demo.
- Typical latency per model.
- Whether the `GET /models` list matches the docs table at the time of the demo.

### 9.2 Proof-of-concept tests (Hour 0-3, blocking)
| # | Test | Pass condition | If it fails |
|---|---|---|---|
| T1 | `curl` the chat completions endpoint with the key | HTTP 200 with a message | Stop and fix key/endpoint before anything else |
| T2 | Same call from a Next.js API route on **Vercel preview** | 200 from the deployed function | Check env vars, region, timeout |
| T3 | `GET /models` | Chosen model ID present | Pick another model from the list |
| T4 | `json_schema` structured output with the extraction schema | Valid JSON in 20/20 sample messages, or Zod passes after one retry | Use `json_object` + Zod + prompt instructions; keep the retry |
| T5 | 30-message eval set (10 Hindi/Devanagari, 10 Hinglish, 10 English; includes conditional, relative-size, fraction-word, injection cases) on 2-3 candidate models | Pick the cheapest model with >= 85% correct line items and 0 invented fields | Fall back to the best-scoring model and widen the manual-fix path |
| T6 | Latency across 10 calls | Median under 8 s | Choose a faster model |
| T7 | Rate-limit probe: 10 parallel calls | No errors, or errors are handled with retry/backoff | Add a queue-free retry and mention the limit in the README |
The model ID lives in an env var (`ADAPTION_MODEL`) so it can change without code edits.

### 9.3 Pipeline
```
Paste message -> redact phones -> [Adaption: extract JSON] -> Zod validate
 -> normalise units/aliases -> deterministic matcher (DB) -> ambiguity + conditional rules
 -> draft order + order_items + ai_extractions log
 -> operator clarifies/edits -> confirm (DB function: reserve + ledger)
 -> complete (DB function: consume) or cancel (DB function: release)
```
Adaption is the only component that understands free text. Without it the app falls back to the manual builder. That is the meaningful integration: all Hindi/Hinglish/English language understanding goes through Adaption; everything about products, prices, and stock is deterministic.

### 9.4 AI Guardrails (never invent)
1. The prompt contains only the redacted message and the output schema. The catalogue, prices, and stock are never sent.
2. The extraction schema has no fields for IDs, prices, or availability.
3. Every price, variant, and stock figure in the UI comes from the DB.
4. Clarification options come from DB rows. AI output (P1 `reply_text`) can only select among given option IDs.
5. Unmatched items are shown as "Not found". No substitution.
6. Prompt-injection text inside a customer message has no effect on prices or stock because the AI cannot set them.
7. Malformed or low-quality output leads to manual review, not to guesses.

### 9.5 Prompt contract
System: "Extract order items from the customer's message. Return only JSON that matches the schema. Do not guess brands, sizes, or quantities; use null when not stated. Do not add items that are not in the message. Set condition to only_if_available only when the customer says the item should be added only if it is available. Do not output prices or availability." Provide 4-6 few-shot examples (Hindi, Hinglish, English, one conditional, one vague).

### 9.6 Module boundaries (for parallel agents)
| Module | Folder | Owns | Imports |
|---|---|---|---|
| A. Contracts | `/lib/schemas` | Zod schemas and TypeScript types for API, extraction, enums | none |
| B. Database | `supabase/migrations/`, `supabase/seed.sql` | Tables, RLS, SQL functions, seed data | A (names only) |
| C. AI client | `/lib/ai` | Adaption call, prompt, redaction, retry, logging | A |
| D. Matcher | `/lib/matching` | Normalisation, units, matching, ambiguity, conditional rules (pure functions + DB reads) | A |
| E. Inventory service | `/lib/inventory` | Thin wrappers calling SQL functions (RPC) | A |
| F. API routes | `/app/api/**` | Auth context, validation, error mapping | A-E |
| G. UI | `/app/(app)/**`, `/components` | Pages and components | A, F (HTTP only) |
**Rules:** modules talk only through `/lib/schemas` types. Only E calls stock-changing SQL. Only C calls Adaption. UI never touches Supabase tables directly for writes. The schema folder is frozen at Hour 3 (checkpoint CP1); changes need both developers.

## 10. Database Requirements (Supabase PostgreSQL) — Updated Schema

### 10.1 Design rules
- Every business table has `shop_id`. Every child table references its parent with a **composite foreign key** `(shop_id, parent_id)`, so a row can never point to another shop's parent.
- New shops have no sample catalogue; shop names are not globally unique. Shop creation follows verified-email registration. Each shop may expose a shop-specific public ordering URL.
- Money: integer paise. Quantities: `numeric(12,3)` (packs are whole numbers by check/function; loose goods may be decimal).
- `inventory` and `inventory_ledger` are written only by SQL functions (10.4). Application roles cannot write them directly.

### 10.2 Tables
```sql
create extension if not exists pg_trgm;  -- [TEST] availability on the Supabase plan

create table shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  public_slug text not null unique,
  ordering_enabled boolean not null default true,
  logo_url text, brand_colours jsonb, contact_phone text,
  pickup_enabled boolean not null default true, delivery_enabled boolean not null default false,
  delivery_fee_paise integer not null default 0 check (delivery_fee_paise >= 0),
  last_reconciled_at timestamptz,
  created_at timestamptz not null default now()
);

create table shop_members (
  shop_id uuid not null references shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role = 'owner'),
  primary key (shop_id, user_id),
  unique (shop_id)
); -- one owner per shop (D19); whether one owner may own multiple shops is undecided

create table products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  name text not null,
  name_hi text,
  brand text,
  category text,
  allow_pack_multiples boolean not null default false,  -- business rule for "2 kg" = 2 x 1 kg
  active boolean not null default true,
  unique (shop_id, id)
);

create table product_aliases (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  product_id uuid not null,
  alias_norm text not null,                 -- lowercase, normalised
  foreign key (shop_id, product_id) references products(shop_id, id),
  unique (shop_id, product_id, alias_norm)
);
create index on product_aliases(shop_id, alias_norm);
create index product_aliases_trgm on product_aliases using gin (alias_norm gin_trgm_ops);

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  product_id uuid not null,
  label text not null,                       -- "1 kg", "500 ml"
  dimension text not null check (dimension in ('mass','volume','count')),
  sell_mode text not null check (sell_mode in ('packaged','loose')),
  pack_size_base numeric(12,3),              -- g / ml / pc, packaged only
  stock_unit text not null,                    -- common unit or owner-defined custom unit (D16)
  price_paise integer not null check (price_paise >= 0),   -- per pack, or per stock_unit if loose
  sku text,
  active boolean not null default true,
  foreign key (shop_id, product_id) references products(shop_id, id),
  unique (shop_id, id),
  check ((sell_mode = 'packaged' and pack_size_base > 0 and stock_unit = 'pack')
      or (sell_mode = 'loose' and pack_size_base is null and stock_unit <> ''))
);
create index on product_variants(shop_id, product_id) where active;

create table inventory (
  shop_id uuid not null,
  variant_id uuid primary key,
  on_hand numeric(12,3) not null default 0 check (on_hand >= 0),
  reserved numeric(12,3) not null default 0 check (reserved >= 0),
  low_stock_threshold numeric(12,3) not null check (low_stock_threshold >= 0), -- owner-set per variant, no global/automatic default (D35)
  last_stock_verified_at timestamptz,
  last_reconciled_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (shop_id, variant_id) references product_variants(shop_id, id),
  check (reserved <= on_hand)
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  channel text not null check (channel in ('customer_message','public_catalogue','counter')),
  status text not null default 'draft' check (status in
    ('draft','needs_clarification','pending_approval','confirmed','rejected','cancelled','completed')),
  raw_message_redacted text,
  language text,
  customer_label text,
  customer_id uuid,
  fulfillment_method text check (fulfillment_method in ('pickup','delivery')),
  delivery_fee_paise integer not null default 0 check (delivery_fee_paise >= 0),
  delivery_address text, delivery_latitude numeric(9,6), delivery_longitude numeric(9,6),
  display_number text not null,                 -- human-readable per-shop order number (D5)
  subtotal_paise integer not null default 0,
  reason text,                                -- reject / cancel reason
  created_by uuid references auth.users(id),  -- owner creator; public customer identity is tracked via customer_id
  version integer not null default 1,         -- optimistic concurrency
  created_at timestamptz not null default now(),
  confirmed_at timestamptz, completed_at timestamptz, closed_at timestamptz,
  unique (shop_id, id),
  unique (shop_id, display_number),
  check (created_by is not null or channel = 'public_catalogue')
);
create index on orders(shop_id, status, created_at desc);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid not null,
  line_no integer not null,
  raw_text text,
  product_phrase text,
  requested_quantity numeric(12,3),
  requested_unit text check (requested_unit in ('kg','g','l','ml','pc','packet','dozen')),
  brand_hint text, size_hint text,
  condition text not null default 'none' check (condition in ('none','only_if_available')),
  resolution text not null default 'ambiguous' check (resolution in
    ('resolved','ambiguous','not_found','skipped_unavailable','removed')),
  clarification_reason text check (clarification_reason in
    ('variant','pack_multiple','unit_mismatch','relative_size','missing_quantity')),
  variant_id uuid,
  candidate_variant_ids uuid[] not null default '{}',   -- validated by API; shown as options
  quantity numeric(12,3),                    -- in the variant's stock_unit
  unit_price_paise integer,
  foreign key (shop_id, order_id) references orders(shop_id, id) on delete cascade,
  foreign key (shop_id, variant_id) references product_variants(shop_id, id),
  unique (order_id, line_no),
  check (resolution <> 'resolved' or (variant_id is not null and quantity > 0 and unit_price_paise is not null))
);

-- D22–D33: basic customers, full manual payment records and non-GST receipts.
-- Customer fields are optional for owner-created counter/walk-in orders; storefront orders require OTP-verified name/mobile (D44). Saving a shop customer requires both name and phone.
-- D23's latest choice forbids partial payments, outstanding balances and credit.
create table customers (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null,
  name text not null, phone text not null, normalized_phone text not null,
  auth_user_id uuid references auth.users(id), -- nullable verified storefront identity (D44); no OTP stored
  archived_at timestamptz, created_at timestamptz not null default now(),
  unique (shop_id, normalized_phone), unique (shop_id, id)
);
create table order_payments (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null, order_id uuid not null,
  amount_paise integer not null check (amount_paise > 0),
  method text not null check (method in ('cash','upi','card','other')),
  recorded_at timestamptz not null default now(), recorded_by uuid not null
);

-- PROPOSED technical storage for AD-1; not implemented by this documentation edit.
create table mutation_idempotency (
  shop_id uuid not null references shops(id),
  operation text not null check (operation in ('counter_sale','inventory_adjust')),
  idempotency_key uuid not null,
  payload_sha256 bytea not null check (octet_length(payload_sha256) = 32),
  canonicalization_version smallint not null,
  response_status smallint not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz not null default now(),
  primary key (shop_id, operation, idempotency_key)
);

-- CSV/XLSX preview staging is not applied to product/inventory tables. The approved
-- commit function validates again and inserts all rows atomically or none.
-- Exact template columns and duplicate resolution remain open contract details.
create table catalogue_imports (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null,
  status text not null check (status in ('preview','committed','failed')),
  source_format text not null check (source_format in ('csv','xlsx')),
  owner_confirmed_at timestamptz, created_at timestamptz not null default now()
);
create table catalogue_import_rows (
  import_id uuid not null, row_number integer not null,
  parsed_data jsonb, errors jsonb not null default '[]', duplicate_markers jsonb not null default '[]',
  primary key (import_id, row_number)
);

create table ai_extractions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid,
  model text not null,
  status text not null check (status in ('ok','invalid_json','schema_error','timeout','api_error')),
  latency_ms integer,
  input_hash text,
  redacted_message text,
  output jsonb,
  error text,
  expires_at timestamptz not null default (now() + interval '30 days'), -- D7/D9 purge after 30 days
  created_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references orders(shop_id, id)
);

create table inventory_ledger (
  id bigserial primary key,
  shop_id uuid not null,
  variant_id uuid not null,
  txn_type text not null check (txn_type in
    ('initial_stock','reserve','release','complete_sale','counter_sale','stock_adjustment','reconciliation')),
  on_hand_delta numeric(12,3) not null default 0,
  reserved_delta numeric(12,3) not null default 0,
  on_hand_after numeric(12,3) not null,
  reserved_after numeric(12,3) not null,
  ref_type text not null check (ref_type in ('order','adjustment','adjustment_reversal','reconciliation','seed')),
  ref_id uuid not null,
  reason_kind text check (reason_kind in ('predefined','custom')),
  reason_code text,
  reason_text text,
  reversal_of_ledger_id bigint references inventory_ledger(id), -- proposed; source reference must match shop + variant
  actor_id uuid,                              -- owner actor; null for seed/system; public customer identity is stored separately
  created_at timestamptz not null default now(),
  foreign key (shop_id, variant_id) references product_variants(shop_id, id),
  check (on_hand_delta <> 0 or reserved_delta <> 0),
  check (txn_type <> 'stock_adjustment' or (reason_kind is not null and
    ((reason_kind = 'predefined' and reason_code is not null) or
     (reason_kind = 'custom' and reason_text is not null and length(trim(reason_text)) > 0)))),
  check (reversal_of_ledger_id is null or txn_type = 'stock_adjustment'),
  unique (shop_id, variant_id, txn_type, ref_id),
  unique (reversal_of_ledger_id)                     -- proposed: one reversal per source
);
create index on inventory_ledger(shop_id, variant_id, created_at);

create table reconciliation_sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  status text not null default 'open' check (status in ('open','committed','abandoned')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  committed_at timestamptz,
  unique (shop_id, id)
);
create table reconciliation_lines (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  session_id uuid not null,
  variant_id uuid not null,
  counted_qty numeric(12,3) not null check (counted_qty >= 0),
  foreign key (shop_id, session_id) references reconciliation_sessions(shop_id, id),
  foreign key (shop_id, variant_id) references product_variants(shop_id, id),
  unique (session_id, variant_id)
);
```
Note: ledger uniqueness `(shop_id, variant_id, txn_type, ref_id)` means a variant appears once per order per transaction type. The functions aggregate duplicate lines of the same variant before writing.

### 10.3 Ledger semantics (every stock operation creates a ledger row)
| txn_type | on_hand_delta | reserved_delta | ref | Created by |
|---|---|---|---|---|
| initial_stock | +N | 0 | seed | seed script |
| reserve | 0 | +qty | order | `fn_confirm_order` |
| release | 0 | -qty | order | `fn_cancel_order` (from confirmed) |
| complete_sale | -qty | -qty | order | `fn_complete_order` |
| counter_sale | -qty | 0 | order (channel `counter`) | `fn_create_counter_sale` |
| stock_adjustment | `counted_on_hand - previous_on_hand` | 0 | adjustment batch / reversal reference | `fn_adjust_stock` (P1 MVP; atomic batch) |
| reconciliation | +/-N | 0 | reconciliation session | `fn_commit_reconciliation` (P1) |
Each row stores `on_hand_after` and `reserved_after`, so any row can be checked against the inventory at that moment.

### 10.4 Keeping inventory and ledger consistent
1. **Single writer:** all stock-changing logic lives in `SECURITY DEFINER` SQL functions with `set search_path = public`. Each function checks `auth.uid()` is a member of the target shop, locks the affected `inventory` rows (`SELECT ... FOR UPDATE`, ordered by `variant_id` to avoid deadlocks), updates `inventory`, and inserts ledger rows, all in one transaction.
2. **No direct writes:** `revoke insert, update, delete on inventory, inventory_ledger from anon, authenticated;` and `revoke execute on all functions from public; grant execute on the specific functions to authenticated;`.
3. **Immutable ledger:** a trigger on `inventory_ledger` raises an exception on `UPDATE` or `DELETE`.
4. **Integrity check view** (run in tests/internal validation only; no UI or debug page):
```sql
create view inventory_integrity as
select i.variant_id, i.on_hand, i.reserved,
       coalesce(sum(l.on_hand_delta),0) as ledger_on_hand,
       coalesce(sum(l.reserved_delta),0) as ledger_reserved
from inventory i left join inventory_ledger l using (shop_id, variant_id)
group by i.variant_id, i.on_hand, i.reserved
having i.on_hand <> coalesce(sum(l.on_hand_delta),0)
    or i.reserved <> coalesce(sum(l.reserved_delta),0);
```
An empty result means inventory equals the ledger total. The seed script must write `initial_stock` ledger rows so the view starts empty.
5. Check constraints (`on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand`) are the last line of defence: a bug that would oversell fails the transaction instead of corrupting data.
6. Public catalogue/order functions use shop public slug and allow-listed product/variant fields; anonymous users have no direct RLS access to tenant tables. Public orders are pending and do not reserve stock.

### 10.5 Row Level Security
```sql
create function is_shop_member(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shop_members where shop_id = p_shop and user_id = auth.uid())
$$;
-- enable RLS on every table above, then:
create policy sel on products for select using (is_shop_member(shop_id));       -- same for all tables
-- Orders and order_items: SELECT policies for the owning shop only. No direct INSERT/UPDATE/DELETE policies.
-- All writes, including draft authoring and confirmed-order edits, use authorized RPC/database functions (AD-2).
-- Anonymous access is limited to the scoped public catalogue read. Customer order submit/history/cancel require verified customer session and ownership; no direct anon table access.
```
- The authenticated owner can read the shop's tables. Orders and order items are writable only through authorized database functions (AD-2), including confirmed-order edits. The owner cannot directly set lifecycle states or write `inventory`/`inventory_ledger`; stock and reservation changes occur only in atomic functions.
- New shops start with an empty catalogue (D13). Owner CSV/Excel catalogue/inventory import is MVP, with downloadable template, validation/preview, invalid and duplicate row highlighting, explicit owner confirmation, and atomic all-or-nothing commit; no partial imports. Catalogue editing beyond import is FUTURE. AI alias suggestions require owner approval (D6).

### 10.6 Service-role key rules
The service-role key bypasses RLS. Therefore:
1. It is used **only** in the seed script and migration tooling, run locally or in CI. It is **not** set in the Vercel runtime for user-facing routes in the primary design. API routes use the **user's session** (anon key + user JWT), so RLS and function checks apply.
2. If a route must use the service role (fallback if time is short), it must call `requireShopContext(req)` first. That helper verifies the session with `supabase.auth.getUser()`, loads the user's `shop_members` row, and returns the `shop_id`. Every query then filters by that `shop_id`. A `shop_id` from the request body or URL is **never trusted**.
3. The key is stored only in server environment variables, never prefixed `NEXT_PUBLIC_`, never imported in client components (use `import 'server-only'`), never logged, never committed.
4. A test (AC-12) asserts that shop A's session cannot read or modify shop B's orders, inventory, or ledger, through RLS and through each API route.

## 11. API Specifications — Updated
**Conventions.** MVP `GET /api/orders` has no pagination parameters. JSON over HTTPS. Owner routes require a valid owner session. D44 public catalogue browsing is unauthenticated and allow-listed; customer order submit/history/cancel require a verified customer session. Owner shop context is session-derived, never body-derived. Success: `{ "ok": true, "data": ..., "meta"?: { "duplicate_request": boolean } }`. Error: `{ "ok": false, "error": { "code": "...", "message": "...", "details": {} } }`; `details` is always an object with code-specific keys, or `{}` when empty. Types live in `/lib/schemas/api.ts` (Zod) and are imported by both server and UI. Stock-changing owner routes require an `idempotency_key` (UUID per action). AD-1 full fingerprint tracking applies to counter sales and inventory adjustments; confirm/cancel/complete use state-guarded replay without full mismatch detection. Public-order duplicate suppression is a separate proposal pending user approval; catalogue import has no approved idempotency requirement.

| # | Method + Path | Request body | Response `data` | Main validation | Error codes | Priority |
|---|---|---|---|---|---|---|
| 1 | POST `/api/orders/parse` | `{ message: string, customer_label?: string }` | `{ order, items[], clarifications[] }` | message 1-1000 chars; phone numbers redacted | `VALIDATION_ERROR`, `EXTRACTION_FAILED` (order returned as `draft` with empty items, manual mode), `UNAUTHORIZED` | P0 |
| 2 | GET `/api/orders?status=` | none | `{ orders[] }`, `meta.status_counts` integer map for all statuses | status in enum; no pagination; shop-wide count scope is recommended but OPEN — USER APPROVAL REQUIRED | `VALIDATION_ERROR`, `UNAUTHORIZED`, `NO_SHOP` | P0 |
| 3 | GET `/api/orders/:id` | none | `{ order, items[], stock[], clarifications[] }`, shape per `API_SPECIFICATION.md` §4.6 | owner-shop order | `VALIDATION_ERROR`, `NOT_FOUND`, `UNAUTHORIZED`, `NO_SHOP` | P0 |
| 4 | POST `/api/orders/:id/items` | `{ variant_id, quantity, unit_price_paise_override? }` | updated order | order belongs to the owner; editable in draft/clarification/pending/confirmed; confirmed edits atomically recheck and update reservations; `If-Match` version match | `INVALID_STATE`, `VERSION_CONFLICT`, `VALIDATION_ERROR`, `NOT_FOUND` | P0 |
| 5 | PATCH `/api/orders/:id/items/:itemId` | `{ variant_id?, quantity?, unit_price_paise_override?, remove?: true }` | updated order | owner-owned order editable in draft/clarification/pending/confirmed; confirmed edits atomically recheck/update reservations; variant in candidates or active in shop; `If-Match` version match | `INVALID_STATE`, `VERSION_CONFLICT`, `VALIDATION_ERROR` | P0 |
| 6 | POST `/api/orders/:id/clarify` | `{ selections: [{ item_id, variant_id, quantity? }] }` | updated order | owner-owned order; each variant is in that item's candidates; quantity valid; `If-Match` version match; confirmed-order edits follow the approved D21 price/audit rules in §8.6; replacement-variant pricing is unspecified | `INVALID_STATE`, `VERSION_CONFLICT`, `VALIDATION_ERROR` | P0 |
| 7 | POST `/api/orders/:id/clarify` (alt body) | `{ reply_text, item_id }` | updated item or unchanged + `unresolved: true` | AI may only pick among existing candidate IDs | `EXTRACTION_FAILED` | P1 |
| 8 | POST `/api/orders/:id/confirm` | `{ version, idempotency_key, acknowledge_low_stock? }` | `{ order, reserved[], skipped[], low_stock_warnings[] }` | owner-owned order; status = `pending_approval`; no unresolved required lines; low-stock acknowledgement flag `{ acknowledge_low_stock: true }` when warnings exist | `INVALID_STATE`, `VERSION_CONFLICT`, `UNRESOLVED_ITEMS`, `INSUFFICIENT_STOCK` (details: per-line available vs requested), `LOW_STOCK_NOT_ACKNOWLEDGED`; successful state-guarded replay returns HTTP 200 with `meta.duplicate_request = true` | P0 |
| 9 | POST `/api/orders/:id/reject` | `{ reason? }` | order | owner-owned order; status in draft / needs_clarification / pending_approval | `INVALID_STATE` | P0 |
| 10 | POST `/api/orders/:id/cancel` | `{ reason?, idempotency_key }` | order (+ released quantities if it was confirmed) | owner-owned order; status in draft / needs_clarification / pending_approval / confirmed | `INVALID_STATE` | P0 |
| 11 | POST `/api/orders/:id/complete` | `{ idempotency_key }` | order | owner-owned order; status = `confirmed`; on_hand and reserved cover the lines | `INVALID_STATE`, `INSUFFICIENT_STOCK` (inconsistent state; should not occur) | P0 |
| 12 | POST `/api/counter-sales` | `{ items: [{ variant_id, quantity, unit_price_paise? }], idempotency_key }` | `{ order (channel counter, status completed), items[] }` | items 1-50; quantity > 0; packs integer; variant active in shop; `available >= quantity`; optional sale price applies to this sale only | `VALIDATION_ERROR`, `INSUFFICIENT_STOCK`, `DUPLICATE_REQUEST` on same key/different payload, `meta.duplicate_request = true` on replay | P0 |
| 13 | GET `/api/inventory?q=&low_stock=` | none | `{ variants: [{ variant, on_hand, reserved, available, last_stock_verified_at, low_stock }] }` | none | `UNAUTHORIZED` | P0 |
| 14 | GET `/api/catalogue?q=` | none | `{ products[] }` with nullable `name_hi`, saved aliases and variants per API §4.5 | Searches name, `name_hi`, variant label and aliases; empty query lists active catalogue; no pagination | `VALIDATION_ERROR`, `UNAUTHORIZED`, `NO_SHOP` | P0 |
| 15 | POST `/api/counter-sales/parse` | `{ transcript }` | `{ draft_items[], clarifications[] }` (no stock change) | same pipeline as 1; draft only | `EXTRACTION_FAILED` | P1 |
| 16 | POST `/api/inventory/adjust` | `{ items: [{ variant_id, counted_quantity, reason: { kind, code?\|text? } }], idempotency_key }` | `{ adjustments: [{ variant_id, previous_on_hand, counted_quantity, difference, on_hand }] }` | owner only; unique variants; count >= reserved and >= 0; required reason; all-or-nothing | `VALIDATION_ERROR`, `RESERVED_CONFLICT`, `DUPLICATE_REQUEST` as AD-1 | Required MVP, sequenced after P0 |
| 17 | POST `/api/reconciliations` | `{ lines: [{ variant_id, counted_qty }] }` | `{ session_id, lines: [{ system_on_hand, reserved, counted, difference, conflict, affected_orders[] }] }` (preview, no stock change) | counted >= 0 | `VALIDATION_ERROR` | P1 |
| 18 | POST `/api/reconciliations/:id/commit` | `{ idempotency_key }` | `{ applied[] }` | session open; every line has counted >= current reserved (re-checked in transaction) | `RECONCILIATION_CONFLICT` (details: `{ variants, affected_orders }`), `INVALID_STATE` | P1 |
| 19 | POST `/api/inventory/:variantId/verify` | `{}` | inventory row | sets `last_stock_verified_at` only | `NOT_FOUND` | P1 |
| 20 | GET `/api/me` | none | `{ user: { email }, shop: { name, last_reconciled_at } }` | authenticated user must have a shop membership | `UNAUTHORIZED`, `NO_SHOP` (403) | P0 |
| 21 | GET `/api/public/shops/:shopSlug/catalogue` | none | shop branding and active product cards with variants/prices/non-numeric availability | shop ordering enabled; no exact stock quantity | `NOT_FOUND` | P0 |
| 22 | POST `/api/public/shops/:shopSlug/orders` | `{ items, fulfillment_method, delivery_address?, delivery_pin? }` | `pending_approval` order plus delivery charge | verified customer session/name/mobile; server-derived configured delivery fee; server stock validation; no reservation; duplicate-submit policy remains OPEN | `VALIDATION_ERROR`, `UNAUTHORIZED`, `INSUFFICIENT_STOCK`, `NOT_FOUND` | P0 |
| 23 | GET `/api/catalogue/import-template?format=csv\|xlsx` | none | downloadable template | owner authenticated | `UNAUTHORIZED`, `NO_SHOP` | P0 |
| 24 | POST `/api/catalogue/import/preview` | CSV/XLSX upload | row-numbered parsed preview with invalid/duplicate highlights | owner authenticated; no writes | `VALIDATION_ERROR` | P0 |
| 25 | POST `/api/catalogue/import/commit` | `{ preview_id, confirmed: true }` | committed import result | owner confirmation, revalidation and one atomic transaction; no idempotency requirement | `VALIDATION_ERROR`, `BUSY` | P0 |
| 26 | POST `/api/orders/:id/payments` | `{ method: cash\|upi\|card\|other, amount_paise }` | payment status/entry | manual full payment only; no partials, credit or gateway | `VALIDATION_ERROR`, `INVALID_STATE` | P1 MVP |
| 27 | GET `/api/orders/:id/receipt?format=pdf` | none | receipt data/PDF | order belongs to owner shop; not a GST invoice | `NOT_FOUND` | P1 MVP |
| 28 | Customer routes (`/api/customers...`) | name, phone, archive/restore/search | customer record | both name+phone required when saved; unique normalized phone per shop; order link optional | `VALIDATION_ERROR`, `DUPLICATE_REQUEST` | P1 MVP |
| 29 | POST `/api/customer/auth/otp` | `{ name, mobile }` | OTP challenge | customer sign-in/up; provider and abuse limits unresolved | `VALIDATION_ERROR`, provider-mapped auth error | P0 |
| 30 | POST `/api/customer/auth/verify` | `{ challenge_id, otp }` | verified customer session | successful session lasts until logout/secure expiry; no repeat OTP for every shop-link open | `VALIDATION_ERROR`, `UNAUTHORIZED` | P0 |
| 31 | GET `/api/customer/orders` | none | complete customer order history | verified session; own orders only; indefinite order history | `UNAUTHORIZED` | P0 |
| 32 | GET `/api/customer/orders/:id` | none | own order detail/current status | verify order ownership; status label mapping beyond Pending remains open | `UNAUTHORIZED`, `NOT_FOUND` | P0 |
| 33 | POST `/api/customer/orders/:id/cancel` | `{}` | cancelled order | only own `pending_approval`; existing transition, no new backend state | `UNAUTHORIZED`, `NOT_FOUND`, `INVALID_STATE` | P0 |

**Idempotency:** bulk adjustment is one idempotent action with one key for the full payload. Same key/same payload replays the original batch result; same key/different payload returns `409 DUPLICATE_REQUEST`. `confirm`, `cancel`, `complete` use state-guarded replay: retries after success return the stored result (HTTP 200, `meta.duplicate_request = true`) before stale-version rejection; this lifecycle path does not detect same-key/different-payload reuse. Counter sales and adjustments perform full key/payload mismatch detection: same key/same payload replays the stored result, while same key/different payload returns `409 DUPLICATE_REQUEST`.
**Concurrency:** the DB functions lock rows. Editing routes 4–6 carry the version last read in `If-Match`, including edits to confirmed orders; confirm carries it in the `version` body field. A stale version returns `VERSION_CONFLICT`. Confirm replay precedes version validation. Confirmed-order edits recheck and update reservations atomically. Confirm checks low-stock warnings and requires acknowledgement before writing reservations; no reservation is written on `LOW_STOCK_NOT_ACKNOWLEDGED`.
**HTTP mapping:** 400 `VALIDATION_ERROR`; 401 `UNAUTHORIZED`; 403 `NO_SHOP`; 404 `NOT_FOUND`; 409 `DUPLICATE_REQUEST`, `INVALID_STATE`, `INSUFFICIENT_STOCK`, `RESERVED_CONFLICT` (details: `{ variants, affected_orders }`), `RECONCILIATION_CONFLICT`, `VERSION_CONFLICT`, `UNRESOLVED_ITEMS`, `LOW_STOCK_NOT_ACKNOWLEDGED`; 502 `EXTRACTION_FAILED` (AI side); 500 otherwise.

## 12. Inventory Synchronisation Logic

### 12.1 Model
`available = on_hand - reserved`. `reserved` covers confirmed orders not yet completed. `on_hand` changes on completion, counter sales, adjustments, and reconciliation.

### 12.2 Operations
| Operation | Preconditions | Effect (one transaction) | On failure |
|---|---|---|---|
| Confirm | status `pending_approval`, all required lines resolved | Lock rows (ordered by variant). For each required line `available >= qty` else abort. Conditional lines failing availability are set `skipped_unavailable`. `reserved += qty`, ledger `reserve`, status `confirmed`, prices re-read and written to lines | Whole transaction rolls back; nothing reserved; 409 `INSUFFICIENT_STOCK` lists each short line |
| Reject | pre-confirmation status | status `rejected` | None |
| Cancel (pre-confirm) | draft / needs_clarification / pending_approval | status `cancelled` | None |
| Cancel (confirmed) | `reserved >= qty` | `reserved -= qty`, ledger `release`, status `cancelled` | Invalid state |
| Complete | status `confirmed` | `on_hand -= qty`, `reserved -= qty`, ledger `complete_sale`, status `completed` | Invalid state; rolls back |
| Counter sale | `available >= qty` | `on_hand -= qty`, ledger `counter_sale`, order created as `completed` | 409 `INSUFFICIENT_STOCK` |
| Insufficient stock at confirm | any required line short | No state change. The operator may edit the quantity, remove the line, or reject | n/a |

### 12.3 Simultaneous online and counter purchase
Last unit, order confirm and counter sale at the same moment:
1. Both transactions try to lock the same `inventory` row. Postgres serialises them.
2. The first updates `reserved` (or `on_hand`). The second then re-evaluates `available`, finds 0, and aborts with `INSUFFICIENT_STOCK`.
3. The loser receives the current available quantity and may reduce, remove, or reject. The `check` constraints guarantee negative or over-reserved stock cannot be stored.
Note: a confirmed (reserved) order **wins** against a later counter sale because reserved stock is not available to the counter. The counter sale is refused, which is correct only if the reservation is real. A shopkeeper who already sold the item physically must record it, or cancel the reservation.

### 12.4 When counter sales are NOT recorded
The system cannot detect them. Recorded stock then exceeds physical stock ("phantom stock"), and the app may confirm an order for goods that are no longer on the shelf.
- OrderPilot shows **recorded** stock, labelled "System stock (recorded)". It never claims real-time physical accuracy without recorded transactions or reconciliation.
- Mitigations in P0: quick counter-sale entry (a few taps), `last_stock_verified_at` shown per variant, low-stock warning at confirmation requiring explicit acknowledgement.
- Mitigations in P1: reconciliation, confidence badges.
- When the operator discovers an item is missing, they reject/cancel the order or (P1) adjust the stock with a reason.

### 12.5 Stock confidence (P1 badges; P0 shows the timestamp)
| Level | Rule `[ASSUMPTION thresholds]` | UI |
|---|---|---|
| Verified | `last_stock_verified_at` within 7 days | green |
| Stale | verified more than 7 days ago | amber |
| Unverified | never verified | grey |
Low-stock: `available <= low_stock_threshold` shows a dashboard warning and is checked before confirm; the owner sets a threshold per variant (D35). No global default or automatic threshold applies. Confidence describes how recently someone counted, not whether the number is right.

### 12.6 Reconciliation workflow (P1)
Problem example: `on_hand = 10`, `reserved = 8`, physical count = 5. Setting `on_hand = 5` would break `reserved <= on_hand`.
1. **Preview** (route 17): for each counted variant compute `difference = counted - on_hand` and `conflict = counted < reserved`. For conflicts, list the confirmed orders holding the reservation (order id, customer label, quantity).
2. **Block:** if any line has `conflict`, commit is refused with `RECONCILIATION_CONFLICT`. The UI shows the affected orders with **Cancel order** and **Edit/Reject** actions. Cancelling a confirmed order releases its reservation (ledger `release`).
3. **Re-run:** the operator previews again; conflicts disappear when `reserved <= counted`.
4. **Commit** (route 18): in one transaction, lock rows, re-check `counted >= reserved`, set `on_hand = counted`, write a `reconciliation` ledger row with `on_hand_delta = counted - on_hand`, set `last_stock_verified_at` and `last_reconciled_at`, update `shops.last_reconciled_at`, mark the session `committed`.
5. Reserved quantities are never changed silently by reconciliation. An explicit operator action on the orders is required first.

## 13. Edge Cases and Failure Scenarios
| Scenario | Expected behaviour |
|---|---|
| AI returns invalid JSON | One retry, then `EXTRACTION_FAILED` and manual builder |
| AI timeout / outage / rate limit | Same fallback. Logged in `ai_extractions`. Stock features unaffected |
| Item not in catalogue | `not_found`. Operator removes or picks manually. No substitution |
| Multiple variants match | `ambiguous`, DB-built options |
| "2 kg atta" with only 1 kg and 5 kg packs | Ask. Never auto-convert to 2 x 1 kg unless `allow_pack_multiples` |
| "tel ka bada packet" | Ask, listing active variants |
| "aadha dozen biscuit" | 6 packs of the selected biscuit variant; ask if several variants |
| Vague quantity ("thoda") | Quantity required from operator |
| Conditional item unavailable | Skipped, order continues |
| Conditional item ambiguous but nothing in stock | Skipped without asking |
| Conditional item becomes unavailable between parse and confirm | Skipped at confirm; required lines still validated |
| Required line short at confirm | Whole confirm rolls back; per-line shortage reported |
| Double-click confirm / complete / cancel | Idempotent. Stock moves once |
| Customer cancels after confirm | Cancel releases reservation |
| Two operators edit the same order | `version` check; second gets `VERSION_CONFLICT` |
| Price changed after draft | Confirm re-reads prices from DB and writes them to lines; UI shows the updated total before and after |
| Variant deactivated after draft | Confirm fails with `UNRESOLVED_ITEMS` for that line |
| Same variant on two lines | Functions aggregate per variant before locking and writing |
| Prompt injection in message | No effect on prices/stock (AI cannot set them) |
| Connection lost mid-request | Request fails visibly; transactions guarantee no partial writes. No offline queue |
| Voice unsupported (P1) | Manual counter sale remains |
| Counter sales never recorded | See 12.4 |
| Reconciliation conflicts with reservations | See 12.6 |
| Ledger/inventory drift (bug) | `inventory_integrity` view flags it; covered by tests |

## 14. Security and Privacy
- **Auth:** Shop-owner registration requires verified email (D1/D10). Storefront order creation requires customer name/mobile verified by OTP and a reusable secure session. Anonymous access is limited to allow-listed storefront/catalogue reads; order/history/cancel functions check verified customer ownership. Owner routes are separately authenticated.
- **Isolation:** composite FKs + RLS + membership-checked DB functions + server-derived shop context (10.1, 10.5, 10.6).
- **Secrets:** `ADAPTION_API_KEY` and any Supabase secret key stay in server env vars. Only the Supabase URL and anon/publishable key may be exposed to the browser. Keys are never committed; `.env.local` is git-ignored; `.env.example` has placeholders.
- **Personal data:** customer messages may contain names, phone numbers, addresses. Phone numbers are redacted before the AI call. AI logs retain redacted original message, structured output, status and relevant errors for 30 days (D7/D9); full prompts/model traces are not retained by default. Retention for message text on indefinite order history remains open.
- **Third-party data policy:** Adaption's data retention/training policy is **unverified**. Use only synthetic or demo messages for the hackathon `[RISK]`.
- **Input validation:** Zod on every route. Length limits on messages. Public checkout abuse controls (rate limits, request-size caps and duplicate submission handling) are unresolved choices; proposed defaults and required approval are recorded in `DECISION_LOG.md`. No public endpoint may be exposed without an approved abuse-control design. Owner-route limits are not specified here.
- **Logging:** no raw messages in application logs; `ai_extractions` stores approved redacted-message/output fields and is purged after 30 days.
- **Legal compliance** (India data-protection rules) is not assessed here `[FUTURE]`.

## 15. UI/UX Requirements
- Next.js + Tailwind, mobile-first, usable on desktop. Hindi + English static labels `[ASSUMPTION]`.
- Screens (P0): Sign-up/verification/login/recovery; Orders; New Order (paste/share + parse); public shop catalogue/cart/checkout; customer OTP sign-in and My Orders history/tracking/reorder; Order Detail; Counter Sale with sale-price override; Inventory; Catalogue; CSV/Excel import preview/confirm.
- Screens (P1 MVP): Voice counter sale; required bulk/single counted-stock adjustment and reversal; Reconciliation; confidence badges; basic customers/search; payment record and receipt; approved alias suggestions.
- AI-read text shows an "AI-read" tag. Prices and stock are visibly DB values.
- Label stock as **"System stock (recorded)"**, never "physical stock".
- Every stock-changing button has a confirm step, loading state, and result toast. Errors from the API `code` map to plain-language messages (e.g. `INSUFFICIENT_STOCK` shows each line's available quantity).
- Low-stock lines are evaluated before reservation. The UI shows amber and requires "I have checked the shelf" before Confirm; the transaction writes no reservation unless the acknowledgement is present.

## 16. MVP Scope and Out-of-Scope
### P0 (mandatory working MVP)
Both D44 ordering channels (manual paste/share + AI draft, and shop-branded public catalogue/cart/checkout); verified-customer online checkout with configured pickup/delivery, delivery charge, manual payment, tracking, indefinite history and reorder; owner review and confirmation; atomic reservation only after confirmation; CSV/Excel catalogue/inventory import with template, validation/preview, duplicate/invalid row highlighting, explicit owner confirmation and atomic all-or-nothing commit; deterministic matching; variant ambiguity detection; clarification; inventory lookup; atomic reserve/release/complete with ledger; cancel/reject; manual counter sale with sale-specific price override; shop isolation; idempotency; per-variant low-stock threshold and dashboard-only alert; `last_stock_verified_at`; `/api/me`, order status counts, catalogue search/detail clarifications; verified-email registration; INR with exact paise; empty initial catalogue; common/custom units; full-payment recording.

### P1 MVP (after every P0 acceptance criterion passes)
Voice counter sale; **required inventory adjustment MVP** (single and bulk actual-count input, reversal, mandatory reason, atomic batch); reconciliation UI and API; confidence badges; `reply_text` clarification; verify-stock action; basic customer records/search; on-screen/PDF receipts and native sharing; shopkeeper-approved alias suggestions.

### FUTURE
Automatic WhatsApp Business API integration and automatic notifications, payment gateway/online collection, partial payment/customer credit, refunds and returns/exchanges, GST calculations/invoices/reports, delivery logistics/tracking service (basic configured pickup/delivery remains MVP), barcode scanning, multi-store, true offline-first / No-Internet Mode, advanced analytics and forecasting, catalogue editing beyond the approved import workflow, learning from corrections.

## 17. Acceptance Criteria
**P0**
- **AC-1 Extraction:** Given "2 kg atta aur 1 Amul butter", two items are returned with the right quantity and unit. Output contains no price, stock, or ID fields. Invalid AI output retries once, then shows the manual builder.
- **AC-2 Matching:** Alias spellings (Latin and Devanagari) match the same product. Unknown phrases are `not_found`. A matched `variant_id` always exists, is active, and belongs to the shop.
- **AC-3 Ambiguity and clarification:** A phrase matching two or more variants (or unresolvable quantity/unit) is `ambiguous`. Options equal DB variants and prices exactly. The order cannot be confirmed until required lines are resolved.
- **AC-4 Units:** "1 litre oil" resolves only to an existing 1 l variant; "2 kg atta" without a 2 kg variant and with `allow_pack_multiples = false` asks; "tel ka bada packet" always asks; "aadha dozen biscuit" gives quantity 6 packs; a kg request against a count-only variant asks.
- **AC-5 Conditional items:** In "agar sugar available hai toh 1 kg bhi add kar dena", sugar is included when stock covers it; skipped (order still proceeds) when it does not; asks only when ambiguous and at least one candidate is in stock; the AI is never asked about availability.
- **AC-6 Lifecycle:** Only the transitions in 8.6 succeed; confirmed-order edits preserve `confirmed` status and increment `version`; other invalid transitions return `INVALID_STATE`.
- **AC-7 Confirm:** Confirm reserves stock for every required line or none. Ledger has one `reserve` row per variant with `reserved_delta > 0`.
- **AC-8 Cancel/Reject/Complete/Confirmed edit:** Cancelling a confirmed order restores `reserved` and writes `release`; rejecting or cancelling before confirm changes no stock; completing reduces `on_hand` and `reserved` equally and writes `complete_sale`. An owner edit to a confirmed order rechecks stock and updates items, reservations and ledger in one transaction; a failed recheck rolls back every effect.
- **AC-9 Insufficient stock:** A confirm with a short required line changes nothing and returns per-line shortages.
- **AC-10 Counter sale:** Recording deducts `on_hand`, writes `counter_sale`, and creates a `completed` counter order; insufficient stock is refused.
- **AC-11 Atomicity and concurrency:** With 1 unit available, 10 simultaneous confirm/counter-sale requests produce exactly one success, no negative stock, `reserved <= on_hand` always. Stock changes and confirmed-order edits cannot make on-hand stock negative; there is no override.
- **AC-12 Isolation:** A user from shop A cannot read or write shop B's data via direct Supabase queries or any API route. No secret key appears in the browser bundle.
- **AC-13 Idempotency:** Repeating confirm, cancel, complete, or counter-sale requests with the same key/state changes stock once.
- **AC-14 Ledger integrity:** After the test suite, `inventory_integrity` returns zero rows; it is a test/internal check only, with no user-facing page.
- **AC-15 AI safety:** Messages with fake prices or "ignore instructions" text change no price, variant, or stock value.
- **AC-16 Low stock:** Before writing any reservation, the transaction evaluates each required line against the low-stock threshold and requires acknowledgement when triggered; without acknowledgement, no reservation is written.
- **AC-17 Terminology:** No UI text or route uses "offline sale" for counter sales.

**Required MVP, sequenced after the P0 gate**
- **AC-18 Voice counter sale:** A spoken phrase produces an editable draft; nothing changes stock until the operator confirms. If speech recognition is unavailable the manual counter sale still works.
- **AC-19 Adjustment (required MVP, sequenced after P0):** Single and bulk requests enter actual counted stock, with a mandatory predefined or custom reason; the system computes `difference = counted_quantity - previous_on_hand`. A count below `reserved` returns `RESERVED_CONFLICT`; a count below zero returns `VALIDATION_ERROR`. There is no negative-stock override. Every changed variant writes an append-only `stock_adjustment` entry with reason, delta, and resulting on-hand. Reversal writes an opposite entry without changing the original. A bulk batch either commits every line or rolls every line back.
- **AC-20 Reconciliation:** With `on_hand 10`, `reserved 8`, counted 5: preview flags a conflict and lists the orders; commit is refused; after the orders are cancelled/edited so that `reserved <= 5`, commit sets `on_hand = 5` with a `reconciliation` ledger row of -5 and updates both verification timestamps.
- **AC-21 Confidence:** Badges follow the 7-day rule `[ASSUMPTION]`.
- **AC-22 reply_text:** The AI can only choose an existing option ID; otherwise the line stays unresolved.

**Contract test cases (documentation requirements; tests not run):** D21 edit preserves existing confirmed-item prices through quantity changes and catalogue price changes; newly added items use current catalogue price; owner override and every edit/override create immutable before/after audit events; stale version has no effects and reservation failure rolls back order/stock/ledger/audit updates; D39 reversal link and duplicate prevention; AD-1 concurrent duplicate replay and mismatch; A2 zero/status counts, A3 all approved search fields and empty results, A4 nullability/empty clarifications; D44 OTP/session, guest-checkout denial, tenant isolation, pickup/delivery, payment boundaries, unavailable-product and quantity validation, pending-only customer cancellation, tracking/history/reorder, no reservation before confirm; duplicate submission behavior only if approved; catalogue import rollback on any row/commit error without requiring idempotency. Detailed cases are in `TESTING_STRATEGY.md`.

## 18. Success Metrics
Hackathon targets `[ASSUMPTION: self-set]`:
| Metric | Target |
|---|---|
| Correct line items on the 30-message eval set | >= 85% |
| Invented variants, prices, or stock quantities in eval and demo | 0 |
| Median time from paste to draft order | <= 10 s |
| Oversell events in the concurrency test | 0 |
| Ledger/inventory mismatches (`inventory_integrity` rows) | 0 |
| End-to-end demo flow completed by a non-developer | >= 2 of 3 testers |
| P0 acceptance criteria passing at feature freeze | 17 of 17 |
Post-MVP product metrics (not measured now): orders per shop per week, time saved per order, share of orders needing manual correction, reconciliation variance.

## 19. Testing Strategy
- **Unit (Vitest):** unit normalisation, quantity words, pack matching table, ambiguity engine, conditional rules, Zod schemas, redaction.
- **AI eval script:** 30+ messages (10 Hindi/Devanagari, 10 Hinglish, 10 English) with expected JSON; includes conditional, relative size, fraction words, and injection cases. Reports accuracy, invalid-JSON rate, and any invented field.
- **DB tests (SQL or Vitest against local Supabase):** confirm/cancel/complete/counter sale; rollback on partial failure; ledger uniqueness replay; `inventory_integrity` empty after each test; reconciliation conflict example (10/8/5).
- **Concurrency script:** N parallel requests on the last unit (AC-11).
- **Security tests:** cross-shop reads/writes via RLS and via every route; grep build output for secret keys.
- **API integration:** route tests for status transitions and error codes.
- **Manual:** J1 and J2 on a real Android phone; deployed URL smoke test after every deploy.

## 20. 48-Hour Roadmap — Updated
**Roles:** Dev A = DB, AI, matching, API logic. Dev B = Next.js UI, API route glue, deployment, demo assets. Both write tests for their own modules.

| Hours | Dev A | Dev B | Checkpoint / dependency |
|---|---|---|---|
| 0-3 | Adaption POC T1-T4, T7. Draft `/lib/schemas` | Repo, Next.js + Tailwind, Supabase project, Vercel project deployed (hello world), env vars set, README skeleton | **CP1 (h3):** schemas frozen, deploy URL live, model chosen provisionally |
| 3-10 | Migrations: tables, composite FKs, RLS, SQL functions (confirm, reject, cancel, complete, counter sale), seed with `initial_stock` ledger | Auth, layout, Orders list, Inventory, Catalogue pages against mock data | Dev B uses typed mocks until functions land |
| 10-18 | AI client, redaction, matcher (units, ambiguity, conditional), `/orders/parse`, eval set T5-T6 | New Order page, Order Detail with clarification UI | **CP2 (h18):** parse works end to end on the deployed app |
| 18-26 | Routes 3-14 with error mapping; DB function tests; concurrency test | Wire real APIs; confirm/cancel/complete UI; Counter Sale page; low-stock acknowledgement | **CP3 (h26):** full J1 + J2 working on the deployed URL |
| 26-30 | P0 bug fixes, `inventory_integrity` and RLS tests, AI prompt tuning | P0 UI polish, error states, mobile test | **CP4 (h30): P0 acceptance run. all P0 acceptance criteria must pass before optional P1 work starts** |
| 30-38 | Required MVP (sequenced after P0): single/bulk counted adjustment API + atomic DB function/tests; then reconciliation API | Required MVP adjustment UI and reversal flow; then reconciliation UI; optional voice/badges only if time remains | Adjustment and reconciliation are release scope; optional features may be cut |
| 38 | **Feature freeze** | **Feature freeze** | Only fixes after this |
| 38-44 | Full regression, security and concurrency tests, README (setup, env, architecture, AI approach, limitations) | Production deploy check, seed demo data, record demo video (<= 3 min) | **CP5 (h44):** deployed URL stable, README complete |
| 44-48 | Pitch slides (5 min), Q&A prep (3 min), final smoke test | Re-record if needed, submission upload, confirm live deployment | Submission checklist (Section 22) |

**Cut list (in order if behind):** (1) `reply_text` clarification; (2) confidence badges; (3) voice counter sale. Bulk counted-stock adjustment and atomicity are approved MVP requirements (D42–D43) and are not cut. Reconciliation timing remains as specified by its existing scope.

## 21. Remaining Risks, Assumptions, and Verification Items

### OPEN — USER APPROVAL REQUIRED (product behavior)

- **D21 edit operation scope:** approved pricing and audit rules are in §8.6. The precise policy for replacing an existing line with a different variant is not specified; do not infer that replacement is a new line or assign its price rule without a product decision.
- **D40 reasons:** approved requirement is predefined and custom mandatory reasons. Suggested list for approval: `count_correction`, `damaged`, `lost`, `found`.
- **D39 reversal scope:** recommended reverse one complete original adjustment batch once; exact opposite entries are linked directly to source ledger rows. A reversal that violates reserved-stock invariants fails atomically.
- **A2:** recommended `meta.status_counts` is shop-wide and independent of optional status filtering; approval did not settle scope.
- **Import contract:** exact template columns/data types, duplicate definition and whether duplicate rows block the whole commit or have another owner-approved resolution, and supported XLSX variants. Recommended default: any invalid/duplicate collision blocks commit; owner edits and reuploads; no update/merge/deduplication is implicit. This still preserves atomicity/no partial import.
- **D44 open product choices:** shop-specific slug creation/change/lifecycle; duplicate submission UX/deduplication; privacy notice and retention/handling of data beyond the indefinitely retained order history; public abuse limits/provider. The approved account sections are exactly My Orders, Saved Addresses, My Profile, Help & Support and Logout; internal My Profile/Help & Support content is unspecified.
- **D44 technical design:** map approved customer-facing labels onto existing backend states without adding transitions. Map provider, image storage/optimization implementation and OTP/session runtime also require design/verification. The approved storefront requirements are in §8.10 and `DECISION_LOG.md`.
- **D44 product decision required:** the cart quantity ceiling is defined against availability shown by the storefront, while the established rule prohibits exposing exact stock quantity. The requirements conflict as written. Server-side validation is mandatory but does not settle the customer-facing quantity ceiling. No resolution is selected; obtain product-owner direction before implementation.

### Proposed technical defaults (not product approvals)

Idempotency mechanics, reversal link schema, lock timeout, and exact A2–A4 response shapes are documented in `API_SPECIFICATION.md`, `DATABASE_SCHEMA.md`, and `INVENTORY_SYNC.md`. They remain design proposals until migration/API review; none has been implemented or runtime-verified.


| # | Item | Type | How to resolve |
|---|---|---|---|
| 1 | Hindi/Hinglish/Devanagari extraction accuracy of the chosen Adaption model | `[TEST]` | T5 eval; pick model by results |
| 2 | Whether `json_schema` with `strict` is enforced | `[TEST]` | T4; fall back to `json_object` + Zod + retry |
| 3 | Adaption rate limits, latency, and available hackathon credits | Unverified | T6, T7; check the account dashboard |
| 4 | REST call works from a Vercel function (region, timeout) | `[TEST]` | T2 |
| 5 | `GET /models` matches the documented model table | `[TEST]` | T3 |
| 6 | Adaption data retention and training policy | Unverified, risk | Use synthetic data only |
| 7 | `pg_trgm` available on the Supabase plan | `[TEST]` | Fall back to `ILIKE` |
| 8 | Web Speech API support for `hi-IN` / `en-IN` on target devices (P1) | `[TEST]` | Manual device test |
| 9 | Persona pain points | `[ASSUMPTION]` | Show demo to 2-3 shopkeepers |
| 10 | Thresholds (similarity 0.5, 7-day verification, low stock 3, 1,000 chars, 10 s) | `[ASSUMPTION]` | Tune from tests |
| 11 | Regional quantity words (paav, dhai, dedh) | `[ASSUMPTION]` | Check with a shopkeeper |
| 12 | Reserve-at-confirm matches how shopkeepers think about "approved" orders | `[ASSUMPTION]` | Ask during demo feedback |
| 13 | A Vercel deployment on a free tier may stay live for the required period | Unverified | Confirm the period and plan limits; keep the Supabase project active |
| 14 | Unrecorded counter sales will always cause stock drift | Inherent limitation | Counter sale UX + reconciliation + honest labelling |
| 15 | Required hackathon maintenance period for the live deployment | Unknown | Read the hackathon rules; set a reminder |

## 22. Hackathon Deliverables (new)
| Deliverable | Requirement | Owner | Done when |
|---|---|---|---|
| Public GitHub repository | Public, clean history, no secrets (`.env.example` only) | Dev B | Verified in a private window |
| Complete README | Problem, features, architecture diagram, setup steps, env vars, seed instructions, AI approach and its limits, test instructions, known limitations | Dev A drafts, Dev B finalises | A new developer can run it from the README |
| Public live deployment | Reachable on Vercel with demo login or demo shop and seeded data | Dev B | Smoke test passes on the public URL |
| Live deployment maintained | Stays up through the required period (period `[to confirm in hackathon rules]`). Keep API credits and the Supabase project active | Dev B | Reminder set; checked daily |
| Demo video | Maximum 3 minutes: paste Hinglish message -> clarification -> confirm -> counter sale conflict -> complete/cancel | Dev B | Under 3:00, uploaded |
| Project pitch | 5 minutes: problem, demo, architecture, safe-AI principle, roadmap | Both | Rehearsed twice with a timer |
| Q&A preparation | 3 minutes: likely questions (accuracy, privacy, unrecorded counter sales, why reserve at confirm, why Adaption, how overselling is prevented) | Both | Answer notes written |
Time reserved: hours 38-48 (about 10 h) for testing, deployment checks, and these deliverables.

## 23. Change Log (v0.1 to v0.2)
| # | Original issue | Correction made | Why it matters | Priority |
|---|---|---|---|---|
| 1 | Ledger had one `delta` column and mixed type names | Ledger now has `on_hand_delta`, `reserved_delta`, `*_after`, `txn_type`, `ref_type/ref_id`, `reason`, `actor_id`, `created_at` and a replay-guard unique key | Reserved and on-hand changes can be audited separately | Critical |
| 2 | Inventory and ledger could silently diverge | Single-writer SQL functions, revoked direct writes, immutable ledger trigger, `inventory_integrity` view, check constraints | Prevents silent drift and overselling bugs | Critical |
| 3 | Order lifecycle vague (`approved`, no cancel/complete) | Seven statuses, transition table, cancel and complete endpoints and functions | Reserved stock must be releasable or consumable | Critical |
| 4 | Unclear reserve vs deduct | Reserve at confirm, deduct at complete, counters deduct immediately | Prevents double-sell with simple cancellation | Critical |
| 5 | No unit or pack handling | Dimensions, unit table, loose vs packaged variants, pack-size matching rules, `allow_pack_multiples` | "2 kg" is never silently turned into 2 packs | High |
| 6 | No conditional requests | `condition` field, skip/ask rules, re-check at confirm | Messages like "agar available ho toh" work without blocking orders | High |
| 7 | Weak shop isolation | Composite FKs, RLS policies, membership function, server-derived shop context | Prevents cross-shop data leaks | Critical |
| 8 | Service-role risk not covered | User-session clients by default; strict rules if service role is used; `server-only` | Service role bypasses RLS | Critical |
| 9 | Reconciliation could break `reserved <= on_hand` | Preview, conflict detection, blocked commit, order resolution first | Avoids invalid inventory state | High |
| 10 | Stock presented as exact | "System stock (recorded)", `last_stock_verified_at`, `last_reconciled_at`, confidence levels, low-stock acknowledgement | Honest about unrecorded counter sales | High |
| 11 | "Offline sale" ambiguous | Renamed to Counter Sale; No-Internet Mode explicitly out of scope; routes renamed `/api/counter-sales` | Removes a major naming confusion | High |
| 12 | Too many MVP items; roadmap contradicted scope | P0/P1/FUTURE split; roadmap cut list only touches P1 | Realistic for 2 developers in 48 h | Critical |
| 13 | Adaption section was assumption-heavy | Verified facts with links, unverified list, POC tests T1-T7 | Avoids invented endpoints and capabilities | High |
| 14 | API did not match DB | Rebuilt API table with validation, errors, priority; every field exists in schema | Contract consistency | High |
| 15 | No idempotency design | State guards, client idempotency keys, ledger unique key | Repeated requests deduct stock only once | Critical |
| 16 | No optimistic concurrency | `orders.version` and `VERSION_CONFLICT` | Two operators editing one order | Medium |
| 17 | `approve` naming | `confirm` (the stock-reserving action) plus separate `complete` | Clear business meaning | Medium |
| 18 | Clarification could involve AI text | Options only from DB; AI (P1) limited to choosing existing option IDs | Never invent variants or prices | High |
| 19 | Voice was P-mandatory in v0.1 yet cuttable | Voice moved to P1 | Removes contradiction | High |
| 20 | Prices stored per variant only | Line price snapshot written at confirm | Auditable order totals | Medium |
| 21 | No hackathon submission plan | Section 22 and roadmap time (hours 38-48) | Submission completeness | High |
| 22 | Phone numbers sent to AI | Regex redaction before AI call; only redacted text stored | Privacy | Medium |

## 24. Final Consistency Check
| Question | Result |
|---|---|
| Functional requirements match MVP scope? | Yes. See Sections 5 and 16 for current P0/P1/FUTURE scope |
| Acceptance criteria match actual features? | Yes. AC-1 to AC-17 map to P0 features, AC-18 to AC-22 to P1 |
| API endpoints match the DB schema? | Yes. Every request field maps to a column or function argument (orders, order_items, inventory, ledger, reconciliation tables) |
| Does the lifecycle prevent overselling? | Yes. Reserve at confirm under row locks, `available` check, check constraints, idempotency |
| Can cancel and complete release or consume reservations? | Yes. `release` (reserved -qty) and `complete_sale` (on_hand and reserved -qty) |
| Can reconciliation handle reserved stock? | Yes. Conflicts block commit until orders are resolved (12.6) |
| Are conditional requests handled correctly? | Yes (8.4, AC-5), including re-check at confirm |
| Are units and pack sizes safe? | Yes. No cross-dimension conversion; pack multiples need an explicit product rule; ambiguity asks |
| Is shop data isolated? | Yes. Composite FKs, RLS, membership checks, server-derived shop context, tests |
| Is P0 achievable in 48 hours by two developers? | Plausible but tight `[ASSUMPTION]`. The roadmap finishes P0 by hour 30, reserves hours 38-48 for testing and delivery, and only P1 can be cut |
| Roadmap vs scope contradiction? | None. Nothing cut-able is labelled P0 |


## 25. Change Log (v0.2 to v0.3)

- Preserved v0.2 unchanged; this version records the documentation decisions below.
- Recovered and applied D1–D43 from prior approved decision discussions; D23's latest user choice replaces the earlier trusted-customer-credit choice.
- Added D44's manual message and public catalogue/cart/checkout channels; public orders remain pending until owner confirmation reserves stock.
- Added approved CSV/Excel catalogue and inventory import to MVP scope with template, validation/preview, row highlighting, owner confirmation, and all-or-nothing commit; template columns and duplicate resolution remain open.
- Canonical database migration directory is `supabase/migrations/`.
- At confirmation, low-stock checks and required acknowledgement happen before reservation writes; a failed acknowledgement leaves stock unchanged.
- Item-add, item-edit, and clarify routes carry the last-read order version in `If-Match`; confirm carries it as `version` in the body. Stale versions return `VERSION_CONFLICT`.
- Removed pagination from the MVP API contract.
- Standardized duplicate success metadata as `meta.duplicate_request`; only counter sales and adjustments return `DUPLICATE_REQUEST` (409) for same-key/different-payload reuse.
- Added approved API additions: `GET /api/me`, order `meta.status_counts`, searchable catalogue fields (`q`, aliases, `name_hi`), and clarification question/options on order detail. Pagination remains rejected for the MVP.
- Standardized `RESERVED_CONFLICT` (details: `{ variants, affected_orders }`) and `RECONCILIATION_CONFLICT` details to include `affected_orders`.
- Standardized API errors on the `{ ok: false, error: { code, message, details } }` envelope; `details` is an object with code-specific keys.
- The AI step has a 15-second total budget including retry.
- `inventory_integrity` is test/internal only and has no separate UI page.
- Keep-alive remains a manual operational task. No public health endpoint, health route, or cron-based health check is part of the MVP.
- Incorporated approved decisions AD-1–AD-8, A1–A6, and PD-1–PD-6, recorded in `DECISION_LOG.md`; where approved scope did not specify field-level details, those details remain marked for technical verification.

- Applied approved product decisions D17–D21: negative stock is blocked without override; returns/refunds/exchanges are excluded; one owner per shop with no staff/shared logins; owner cancellation of confirmed orders preserves released-stock audit history; confirmed-order edits use version checks and transactional reservation revalidation; original item prices persist, new items use current catalogue price, owner overrides are allowed, and edits/overrides retain audit history.
- Applied approved product decisions D39–D43: adjustment reversal is a compensating entry preserving the original; reasons are predefined or custom and mandatory; users enter actual counted stock and the system calculates the difference; bulk counted-stock adjustments are in MVP; any failed bulk line rolls back the full batch.
- Applied D1–D16 and D22–D38 from prior decision history; see `DECISION_LOG.md` for the recovered scope and genuinely open implementation details.
