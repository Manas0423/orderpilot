# TECHNOLOGY_RESEARCH.md — OrderPilot

**Research date:** 12 Dec 2026 | **Based on:** PRD v0.3 (`PRD_v0.2.md`) | **Scope:** documentation only, no application code changed.

**How to read:** `[VERIFIED]` = read on the linked official page on the research date. `[ESTIMATE]` = my calculation or judgement. `[UNVERIFIED]` = not confirmed; needs a test. Vendor pages change; recheck before relying on any number.

---

## 1. Stack in the PRD
| Layer | Choice (from PRD) | Notes |
|---|---|---|
| Frontend + API | Next.js 16, TypeScript, Tailwind CSS (single app, API routes) | PRD forbids microservices |
| Database + Auth | Supabase PostgreSQL, Supabase Auth, RLS, SQL functions | Stock logic lives in `SECURITY DEFINER` functions |
| AI | Adaption AI (REST chat completions) | Only language understanding goes to AI |
| Hosting | Vercel | Deployed early, kept live through the hackathon period |

## 2. Next.js 16 requirements `[VERIFIED]`
- Minimum Node.js is 20.9.0 (LTS); Node 18 is no longer supported. TypeScript minimum is 5.1.0. Supported browsers: Chrome 111+, Edge 111+, Firefox 111+, Safari 16.4+. Source: [Next.js: upgrading to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16) (researched 12 Dec 2026).
- Next.js 16 was announced on 21 Oct 2025: [Next.js 16 blog](https://nextjs.org/blog/next-16).
- Implication `[ESTIMATE]`: set Node 20.x or newer in Vercel project settings and `engines` in `package.json` (a documentation note only; no code was changed).

## 3. Free AI APIs and limitations
**PRD position:** Adaption AI is the chosen provider. Other providers below are researched only as a **contingency if Adaption POC tests T1-T7 fail**; adding one would need an adapter module and a PRD change. It is not a current requirement.

### 3.1 Adaption AI (primary)
| Item | Finding | Status | Source |
|---|---|---|---|
| Endpoint | `POST https://api.prod.adaptionlabs.ai/api/v1/chat/completions` | [VERIFIED] | [Chat completions](https://docs.adaptionlabs.ai/api/resources/chat/subresources/completions/methods/create/) |
| Auth | `Authorization: Bearer $ADAPTION_API_KEY` | [VERIFIED] | same |
| Structured output | `response_format` types `text`, `json_object`, `json_schema` (with `name`, `schema`, `strict`) | [VERIFIED] documented; enforcement per model [UNVERIFIED] | same |
| Responses API | `POST /api/v1/responses` | [VERIFIED] | [Responses create](https://docs.adaptionlabs.ai/api/resources/responses/methods/create/) |
| SDK | Python SDK (`pip install adaption`, 0.16.0+); no Node SDK found in the docs reviewed | [VERIFIED] / absence not proof | [Quickstart](https://docs.adaptionlabs.ai/inference-stacks/quickstart/) |
| Models | `gemma-4-31b-it`, `glm-5.2`, `qwen3.5-397b`, `gemma-4-26b-a4b-it`, `qwen3.8-27b`, `deepseek-v4-flash`, `glm-5.3-flash`, `nemotron-SEA-LION-v4.8-120b-a12b`, `qwen-SEA-LION-v5-397b-a17b-plus` | [VERIFIED] | [Models](https://docs.adaptionlabs.ai/inference-stacks/models/) |
| Pricing | Credits per 1M tokens, e.g. `deepseek-v4-flash` 0.045 in / 0.14 out; `gemma-4-31b-it` 0.09 / 0.34; `qwen3.5-397b` 0.55 / 3.50 | [VERIFIED] | [Models](https://docs.adaptionlabs.ai/inference-stacks/models/) |
| Credits | Unused credits stay on the balance; monthly credits are added on top | [VERIFIED] | [FAQ](https://docs.adaptionlabs.ai/resources/faq/) |
| Free allowance for new accounts, credit-to-currency rate, rate limits, Hindi/Hinglish quality, data retention policy | Not found in the pages reviewed | [UNVERIFIED] | Check account dashboard; PRD tests T5-T7 |

### 3.2 Contingency providers (not in PRD)
| Provider | Free-tier facts | Limitations | Source |
|---|---|---|---|
| Google Gemini API | A Free tier exists for certain models; some models are "not available on the Free tier"; limits are measured as RPM, TPM, RPD, vary by model, and RPD resets at midnight Pacific time [VERIFIED] | Exact free RPM/RPD for the specific model you would choose must be read in AI Studio; Hindi/Hinglish quality [UNVERIFIED]; whether free-tier prompts may be used by the provider to improve products was not checked [UNVERIFIED] | [Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [Pricing](https://ai.google.dev/gemini-api/docs/pricing), [Billing](https://ai.google.dev/gemini-api/docs/billing) |
| Groq | Free Plan limits table lists e.g. `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` at 30 RPM, 1,000 requests/day, 8K tokens/minute, 200K tokens/day [VERIFIED]. Limits apply per organisation | Tokens-per-minute (8K) is tight for few-shot prompts; Hindi quality [UNVERIFIED]; the page says exact limits are in your account | [Groq rate limits](https://console.groq.com/docs/rate-limits) |

`[ESTIMATE]` An extraction call of about 800 input + 200 output tokens (few-shot prompt included) means 8K tokens/minute allows roughly 8 calls per minute on Groq free, which is enough for a demo but not for several simultaneous shops. The token sizes are my assumption; measure in POC T5/T6.

### 3.3 Recommendation within the PRD `[ESTIMATE]`
Run POC T1-T7 on Adaption first. Pick the cheapest listed model that passes the 30-message eval. Keep the model ID in `ADAPTION_MODEL`. Because the extraction is a small structured-output task, cheaper models (e.g. `deepseek-v4-flash`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`) are the natural candidates to test first, but their Hindi/Hinglish accuracy is **not verified**.

## 4. Supabase `[VERIFIED]` (12 Dec 2026)
Free plan, from [Supabase pricing](https://supabase.com/pricing):
| Resource | Free plan |
|---|---|
| Active projects | 2 |
| Pausing | Projects paused after **1 week of inactivity** |
| Database size | 500 MB per project |
| Egress | 5 GB (cached egress 5 GB) |
| File storage | 1 GB (50 MB max upload) |
| Auth MAUs | 50,000 |
| Edge Function invocations | 500,000 |
| Realtime | 200 concurrent connections, 2M messages/month |
| Automatic backups | **Not included** |
| Point-in-time recovery | **Not included** |
| Log retention | 1 day |
| Custom SMTP | Included on Free |
| Support | Community |
Pro plan: $25/month, 8 GB disk (then $0.125/GB), 250 GB egress, daily backups kept 7 days, no pausing, 7-day log retention. PITR is a paid add-on ($100/month per 7 days of retention). Source: same pricing page.

**Important auth limit:** Supabase Auth's built-in email provider sends only **2 emails per hour** per project on every plan; the limit can be configured only with custom SMTP or a Send Email hook. Source: [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits). This directly affects the PRD's "email login" plan (PRD 14). See THIRD_PARTY_SERVICES.md section 3.

**Compatibility with the PRD:** RLS, SQL functions (RPC), `pg_trgm` are standard Postgres/Supabase features. `pg_trgm` availability on the Free plan is `[UNVERIFIED]` and remains PRD test item 7.

## 5. Vercel `[VERIFIED]` (12 Dec 2026)
Hobby plan, from [Hobby plan](https://vercel.com/docs/plans/hobby) and [Limits](https://vercel.com/docs/limits):
| Item | Hobby |
|---|---|
| Function invocations | First 1,000,000 / month |
| Fast Data Transfer | First 100 GB / month |
| Fast Origin Transfer | First 10 GB |
| CDN requests | First 1,000,000 |
| Active CPU | 4 hours; provisioned memory 360 GB-hrs |
| Function max duration | 300 s (default and max) |
| Function memory/CPU | 2 GB / 1 vCPU |
| Deployments per day | 100 |
| Build time | 45 minutes max |
| Runtime logs | 1 hour retained |
| Projects | 200 |
| Over-limit behaviour | You cannot buy more; in most cases you wait 30 days; a Hobby team can be paused |
| Cron jobs | Not used for MVP keep-alive; keep-alive is manual (see DEPLOYMENT_RESEARCH.md). |

**Commercial use:** Vercel's Terms (section 4) say Hobby may be used "only ... for your personal or non-commercial use" and Vercel may disable Hobby deployments with or without notice ([Terms of Service](https://vercel.com/legal/terms)). A hackathon demo fits Hobby; charging shops would need Pro ([Vercel pricing](https://vercel.com/pricing): Pro $20/month per developer seat, $20 included usage credit).

## 6. Inventory synchronisation technologies
The PRD requires atomic stock updates and no overselling, not real-time sync across devices. Options:
| Technology | What it gives | Fit for PRD | Source |
|---|---|---|---|
| **Postgres row locks (`SELECT ... FOR UPDATE`)** | Concurrent transactions touching the same row wait for each other until commit; other writers/lockers are blocked, readers are not | **Core of PRD 10.4 and 12.3.** Zero extra cost | [PostgreSQL explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html) |
| CHECK constraints (`on_hand >= 0`, `reserved <= on_hand`) | Database refuses invalid states | In PRD schema as last line of defence | PostgreSQL docs (standard feature) |
| `SECURITY DEFINER` SQL functions via Supabase RPC | One transaction per business action, membership check inside | In PRD | [Supabase docs](https://supabase.com/docs) |
| Idempotency keys + unique ledger key | Repeated requests don't deduct twice | In PRD | n/a (design pattern) |
| Supabase Realtime (Postgres Changes) | Pushes row changes to browsers; Free plan 200 concurrent connections, 2M messages/month | **Not required by PRD.** Optional later so two devices see stock change without refresh | [Supabase pricing](https://supabase.com/pricing) |
| Message queues, Redis, CRDT/offline-sync engines | Distributed or offline sync | **Out of scope** (PRD: no microservices, no true offline-first) | n/a |

`[ESTIMATE]` For a single Next.js app talking to one Postgres database, the database itself is sufficient for atomicity; extra infrastructure would add cost and risk without meeting a PRD requirement.

## 7. Notifications
**The PRD contains no notification requirement.** Customer messaging (WhatsApp Business API) is FUTURE, and the PRD says the operator copies clarification text manually. Therefore no notification service is needed for the MVP. The only email the MVP depends on is **Supabase Auth email** (login). Details and options are in THIRD_PARTY_SERVICES.md.

## 8. Database backup and recovery
| Topic | Finding | Source |
|---|---|---|
| Free plan | No automatic backups; no PITR; backups not downloadable from the dashboard for Free projects | [Pricing](https://supabase.com/pricing), [Free plan backups FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups), [Production checklist](https://supabase.com/docs/guides/deployment/going-into-prod) `[VERIFIED]` |
| Supabase recommendation | Free projects should regularly export data with the Supabase CLI `db dump` and keep off-site backups | [Database backups](https://supabase.com/docs/guides/platform/backups) `[VERIFIED]` |
| Pro | Daily backups, 7-day retention; PITR add-on (restore to second-level granularity) | [Database backups](https://supabase.com/docs/guides/platform/backups), [Pricing](https://supabase.com/pricing) `[VERIFIED]` |
| PRD-specific | `inventory_ledger` is append-only, so inventory can be rebuilt from `initial_stock` + ledger rows, and `inventory_integrity` detects drift | PRD 10.4 |
Recommended low-cost routine `[ESTIMATE]`: take a `db dump` (schema + data) before every demo/deploy and weekly, store off-site, and test one restore into a second free project once before submission. Full steps in DEPLOYMENT_RESEARCH.md.

## 9. Gaps still open (carry into PRD section 21)
1. Adaption free credits, rate limits, Hindi/Hinglish quality, JSON-schema enforcement, data policy.
2. `pg_trgm` on Free plan.
3. Manual keep-alive cadence and required maintenance period (see DEPLOYMENT_RESEARCH.md).
4. Required hackathon maintenance period (set by organisers).
