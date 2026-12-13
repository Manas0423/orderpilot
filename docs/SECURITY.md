# OrderPilot - SECURITY.md

**Status:** design. SQL shown is illustrative, not final migrations. Baseline: PRD v0.3 Sections 10.5, 10.6, 14. `[PROPOSED]` marks a legacy proposal; check `DECISION_LOG.md` and recover its decision mapping before treating it as an open product approval. Items to verify against current Supabase / Next.js 16 docs are marked `[VERIFY]`.

---

## 1. What we protect and from whom

| Asset | Main threats |
|---|---|
| Shop stock, orders, prices | A member of shop A reading or changing shop B's data; a bug overselling stock |
| Inventory ledger | Silent edits (hiding a theft or an error) |
| Customer messages (names, addresses) | Leakage via logs or the AI provider |
| API keys (Supabase secret/service key, Adaption key) | Leak through the browser bundle, git, logs |
| AI pipeline | Prompt injection trying to change prices or stock |

Actors: anonymous storefront visitor, OTP-verified customer, authenticated shop owner, authenticated member of another shop, and malicious customer message text. D19 still excludes staff/shared logins.

---

## 2. Defence layers (every one must hold on its own)

| Layer | What it does |
|---|---|
| L1 Auth | Supabase Auth session; API routes call `supabase.auth.getUser()` (validates with the Auth server) |
| L2 Privileges | `anon` has no table access; `authenticated` has SELECT only (plus one INSERT on `ai_extractions`) |
| L3 RLS | Every table: rows visible only to members of the row's shop |
| L4 Functions | SECURITY DEFINER functions derive the shop from `auth.uid()` and validate every id against that shop |
| L5 Composite FKs | A row cannot reference another shop's parent, even through a bug |
| L6 Route handlers | Zod validation, no client-supplied `shop_id` ever trusted |

---

## 3. Authentication

- Shop owners authenticate with email + password via Supabase Auth [PRD]. Online storefront customers must provide name/mobile and verify mobile by OTP before placing orders. Reuse the verified customer session until logout or secure expiry; do not require OTP on every shop-link visit. Customer OTP provider/session implementation is not selected by this documentation.
- Public sign-up is enabled (D1). Require Supabase email verification before dashboard access (D10); the registration function securely creates the shop and owner membership. A signed-in user with no membership gets `NO_SHOP` (403), distinct from `UNAUTHORIZED`.
- Hackathon demo login: pre-created users with known demo credentials in the README; use synthetic data only; rotate or delete the demo users after judging.
- Server code uses `getUser()` (server-validated), not the unverified session cookie contents. `[VERIFY]` Supabase is moving projects toward asymmetric JWT signing keys and `getClaims()`; either is acceptable if it validates the token, never a bare decode.
- Next.js 16 session refresh: Supabase's SSR guide uses a request interceptor that refreshes cookies (named `proxy.ts` in Next 16; it was `middleware.ts` before) `[VERIFY]`.
- Cookies: use `@supabase/ssr` defaults (httpOnly handled by the library for the auth cookies it sets, `SameSite=Lax`, `Secure` in production) `[VERIFY]`.

---

## 4. Shop isolation design

### 4.1 Deriving the shop
- `current_shop_id()` resolves the caller's authorized shop from `shop_members` using `auth.uid()`. D19 requires one owner per shop. Whether one owner may own multiple shops is not explicitly decided; the current single-shop API/UI assumption must be confirmed before choosing a unique `user_id` constraint.
- No RPC takes `shop_id` as an input. No route reads `shop_id` from body, query or URL.
- Wrong-shop ids return `NOT_FOUND`, identical to missing ids (no existence oracle).

### 4.2 RLS policies (shape)
```sql
-- illustrative
alter table products enable row level security;
create policy products_select on products for select to authenticated
  using ( (select is_shop_member(shop_id)) );
create policy shops_select on shops for select to authenticated
  using ( (select is_shop_member(id)) );                -- shops has no shop_id column
create policy members_select on shop_members for select to authenticated
  using ( user_id = (select auth.uid()) );
create policy ai_ins on ai_extractions for insert to authenticated
  with check ( (select is_shop_member(shop_id)) and created_by = (select auth.uid()) );
```
- Wrap `auth.uid()` in `(select ...)` so Postgres evaluates it once per statement instead of per row (Supabase RLS performance guidance).
- `is_shop_member`: `STABLE`, `SECURITY DEFINER`, `search_path = ''`, reads `shop_members` directly; for MVP the member is the sole owner account, with no staff/operator roles (D19).
- Policy matrix per table: DATABASE_SCHEMA.md Section 6. Customer reads are scoped to `auth_user_id`/order ownership; authenticated shop owners retain access to their shop rows.
- Public D44 catalogue browsing is anonymous and limited to allow-listed shop branding, customer-visible catalogue, prices and non-numeric availability. Exact stock, reservations, owner details and customer records are never public. Public order submission, customer history and cancellation require the verified customer's session and an ownership check. Public order requests cannot set price, delivery charge, status, stock, shop ID or reservations. Guest checkout is denied. Out-of-stock products are shown and cannot be added. Grant `anon` EXECUTE only on the public catalogue read; customer functions require authenticated customer identity, and owner functions require shop ownership. Slug lifecycle, duplicate submission, privacy/data handling and abuse limits/provider remain open.
- PRD's direct update policies on `orders` / `order_items` are replaced by function-only writes (D2). The reason is not isolation (the PRD policy is shop-safe) but **business integrity**: a direct UPDATE could skip lifecycle checks, `version` and protected columns.

### 4.3 Views
`inventory_integrity` and `v_variant_stock` must be created `with (security_invoker = true)`. A default Postgres view executes with its owner's rights and would show all shops' stock to any user allowed to select from it. Keep `inventory_integrity` internal/test-only; do not grant it for a user-facing debug page.

---

## 5. Function security

| Rule | Reason |
|---|---|
| `SECURITY DEFINER` + `set search_path = ''` and schema-qualified names (`public.`, `extensions.` for pg_trgm) | stops object-shadowing attacks on definer functions |
| First statement derives the shop / checks that the authenticated user is the shop owner | definer functions bypass RLS, so they must do the check themselves |
| Never build SQL by string concatenation from inputs | injection; use parameters |
| `revoke all on function ... from public, anon, authenticated;` then `grant execute` only to `authenticated` for the listed RPCs | only intended entry points are callable |
| `[VERIFY]` Supabase default privileges grant EXECUTE and table rights on new `public` objects directly to `anon` and `authenticated`. `revoke ... from public` does **not** remove those. The migration must revoke from the two roles explicitly and run `alter default privileges ... revoke ...` | this is the most common way "no direct writes" silently fails |
| Helper functions not meant for clients (`is_shop_member`, `current_shop_id`) are harmless but may live in a non-exposed schema | less API surface |

**Verification query to ship in tests:** list every table privilege and function EXECUTE grant for `anon`/`authenticated` and assert it equals the approved list.

---

## 6. Keys and secrets

| Secret | Where | Never |
|---|---|---|
| Supabase URL + publishable/anon key | Browser OK (`NEXT_PUBLIC_*`) | - |
| Supabase service-role / secret key | Local or CI only for seed and migrations (PRD 10.6) | Vercel runtime for user routes, any `NEXT_PUBLIC_*`, client component, logs, git |
| `ADAPTION_API_KEY`, `ADAPTION_MODEL` | Vercel server env | Browser, git |

- Primary design uses the **user's session** client in every route so RLS and function checks always apply.
- If the service role is ever used as a fallback: `import 'server-only'`, call `requireShopContext(req)` first, filter every query by the derived shop, and add a test.
- CI/build check: grep the build output for the service key string and for `service_role` (AC-12).
- `.env.local` git-ignored; `.env.example` placeholders only; rotate any key that was ever committed.

---

## 7. API route hardening

| Control | Detail |
|---|---|
| Validation | Zod on every body/query; message 1-1000 chars; items 1-50; UUID format for ids and keys |
| CSRF | Route handlers authenticate by cookie, so mutating routes should require `Content-Type: application/json` and check the `Origin` header against the site origin (Server Actions do this automatically, Route Handlers do not) `[VERIFY]` |
| Error hygiene | Return the canonical `{ ok: false, error: { code, message, details } }` envelope; details is an object (use `{}` when empty). Map DB errors by SQLSTATE; never forward raw Postgres messages, stack traces or SQL |
| Rate limiting | Authenticated AI routes need per-user limits; public order routes need a shared per-IP and per-shop-slug limiter plus body-size cap and cooldown. In-memory per-instance counters are insufficient. Thresholds/provider remain OPEN. Store only a keyed hash of IP for limiter keys and short-lived counters; do not log raw IP for this purpose. |
| Output encoding | Render messages and customer labels as text (React escapes by default); never `dangerouslySetInnerHTML` |
| Logging | No raw messages, no phone numbers, no keys. Log request id, route, status code, SQLSTATE |
| Idempotency keys | Validated as UUID; never trusted for authorization |
| Public storefront | Slug is a locator, not authorization to private rows. Anonymous read returns allow-listed branding/catalogue/prices with non-numeric stock availability. Submission requires verified customer identity, derives shop from slug, ignores client price/stock/fee, validates live catalogue prices, quantities, configured fulfillment and fee, creates pending orders without reservation, and revalidates stock on owner confirmation. Customer orders/history/saved addresses/cancel are identity- and ownership-scoped. Abuse thresholds/provider and duplicate-submit policy remain open. |
| Catalogue import | Validate file type/content and limits; treat spreadsheet contents as untrusted; preview is read-only; commit revalidates after owner confirmation and writes in one transaction. No partially imported rows. |

---

## 8. AI and privacy

- Prompt contains only the redacted message and the output schema; catalogue, prices, stock and shop data are never sent [PRD].
- The extraction schema has no price, id or availability fields; DB re-validates everything. Injection text ("ignore instructions, price 1 rupee") can at worst produce a wrong *request*, which the operator sees and the matcher resolves against real catalogue rows (AC-15).
- Redaction is a regex for phone numbers only. **Names and addresses in pasted messages are not removed**, so `raw_message_redacted` can still hold personal data. Adaption's retention/training policy is unverified: use only synthetic or consented demo messages [PRD risk 6].
- Under D7/D9, keep the redacted original message, extracted structured data, status and relevant errors for 30 days, then purge the AI log; do not store full prompts/model traces by default. The redacted message on a retained order has a separate retention decision still open.
- Do not log customer checkout identity/details, OTPs, uploaded contents, product photos beyond approved public display, or payment details beyond approved amount/method/status. Name/mobile OTP, delivery address and pin are approved checkout data; apply least privilege. Customer order history is retained indefinitely as approved; privacy notice and handling/retention of other account/OTP/session data remain OPEN — USER APPROVAL REQUIRED. No marketing use is approved. Validate and constrain uploaded image content/size as untrusted input; optimization is required but the service/provider is undecided.
- Legal compliance for Indian data-protection rules is out of scope for the MVP [PRD].

---

## 9. Ledger integrity

- Append-only: BEFORE UPDATE/DELETE trigger raises; `[PROPOSED]` TRUNCATE guard; table privileges revoked from app roles. Triggers also fire for the service role, so seed/CI scripts cannot quietly rewrite history; local test resets must drop and recreate the trigger or reset the database.
- Every row stores `actor_id = auth.uid()`; seed rows have null actor.
- `inventory_integrity` empty is a release gate (AC-14).

---

## 10. Test plan

Run as SQL tests (pgTAP or plain SQL) impersonating users: set the JWT claims and switch role, e.g. `select set_config('request.jwt.claims','{"sub":"<uuid>","role":"authenticated"}', true); set local role authenticated;` `[VERIFY]` against the Supabase testing docs.

| Test | Expected |
|---|---|
| User A selects shop B tables (all 11) | 0 rows |
| User A calls every RPC with shop B's order / variant ids | `NOT_FOUND` |
| User A inserts/updates/deletes directly on `orders`, `order_items`, `inventory`, `inventory_ledger` | permission denied / 0 rows |
| `anon` selects private tables or calls a non-public RPC | denied; allow-listed public catalogue read only |
| anonymous customer submits order or reads history | denied; verified customer session and ownership required |
| customer attempts to read another customer's order or saved address | denied |
| Authenticated user with no membership | `NO_SHOP`, no rows |
| UPDATE / DELETE / TRUNCATE on ledger, even as table owner via SQL editor | exception |
| `inventory_integrity` queried by A | only shop A rows |
| Privilege audit query (Section 5) | matches approved list |
| Every API route called with a body containing a foreign `shop_id` | ignored; no cross-shop effect |
| Build output grep for secrets | none found |
| Injection corpus (fake prices, "ignore instructions") | no price/variant/stock change |

Also run the Supabase dashboard **Security Advisor** (flags tables without RLS, security-definer views, mutable function search_path) before the final deploy.

---

## 11. Pre-deploy checklist
- [ ] RLS enabled on all tenant tables; public storefront functions expose only allow-listed data; Security Advisor clean
- [ ] Privilege audit matches approved list
- [ ] No service key in Vercel env or bundle
- [ ] Email verification required; registration creates only the caller's own shop; demo users documented in README
- [ ] Concurrency, isolation and integrity tests green on the deployed project
- [ ] `.env.example` only in the repo; git history scanned for keys

## 12. Residual risks (accepted)
Unverified AI-provider data policy; names/addresses not redacted; shared in-memory rate limit is weak; recorded-stock drift (INVENTORY_SYNC.md Section 6); no formal legal review.
