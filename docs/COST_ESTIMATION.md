# COST_ESTIMATION.md — OrderPilot

**Research date:** 12 Dec 2026 | **Based on:** PRD v0.3 | Documentation only.
**Read this first:** prices and limits are `[VERIFIED]` from official pages (linked). Everything about *how many* requests, tokens, or rows a shop generates is an `[ESTIMATE]` built on assumptions I made, because the PRD contains no usage data. Adaption credit-to-dollar conversion is `[UNVERIFIED]`, so AI cost is shown in credits, not dollars.

---

## 1. Verified price inputs
| Item | Value | Source |
|---|---|---|
| Supabase Free | $0; 500 MB DB, 5 GB egress, 50k MAU, paused after 1 week idle, no backups | [Supabase pricing](https://supabase.com/pricing) |
| Supabase Pro | $25/month; 8 GB disk then $0.125/GB; 250 GB egress then $0.09/GB; daily backups 7 days; no pausing | same |
| Supabase PITR add-on | $100/month per 7 days retention (Pro and above) | same |
| Vercel Hobby | $0; 1M function invocations, 100 GB transfer, 4 h Active CPU; non-commercial | [Hobby plan](https://vercel.com/docs/plans/hobby), [Terms](https://vercel.com/legal/terms) |
| Vercel Pro | $20/month per developer seat, includes $20 usage credit | [Vercel pricing](https://vercel.com/pricing) |
| Vercel on-demand | $0.60 per 1M invocations; Active CPU from $0.128/hour; memory from $0.0106/GB-hr | [Fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines) |
| Adaption models (credits per 1M tokens, in / out) | `deepseek-v4-flash` 0.045 / 0.14; `gemma-4-31b-it` 0.09 / 0.34; `qwen3.5-397b` 0.55 / 3.50 | [Adaption models](https://docs.adaptionlabs.ai/inference-stacks/models/) |
| Resend email Free | 3,000/month, 100/day | [Resend pricing](https://resend.com/pricing) |

## 2. Usage assumptions `[ESTIMATE]`
| Assumption | Value | Basis |
|---|---|---|
| Customer-message parses per shop per day | 30 | My assumption |
| Counter sales per shop per day | 30 | My assumption |
| Days per month | 30 | |
| AI tokens per parse | 800 input + 200 output | Few-shot prompt + short JSON; measure in POC T5/T6 |
| API requests per parsed order lifecycle | 15 | parse, edits, clarify, confirm, complete, list/refresh |
| API requests per counter sale | 3 | search, record, refresh |
| Storage per order (order, items, ledger, AI log, indexes) | about 6 KB | Rough guess; measure after seeding |
| Tiers | T0 demo: 1 shop; T1 pilot: 10; T2 early: 100; T3 growth: 1,000 | Illustrative |

## 3. Derived monthly volumes `[ESTIMATE]`
| Tier | AI parses | Orders (incl. counter) | Function invocations | New DB data / month | AI tokens in / out (M) |
|---|---|---|---|---|---|
| T0 Demo (1 shop) | 900 | 1,800 | 16,200 | about 10.5 MB | 0.7 / 0.2 |
| T1 Pilot (10) | 9,000 | 18,000 | 162,000 | about 105 MB | 7.2 / 1.8 |
| T2 Early (100) | 90,000 | 180,000 | 1.62M | about 1.05 GB | 72 / 18 |
| T3 Growth (1,000) | 900,000 | 1.8M | 16.2M | about 10.5 GB | 720 / 180 |
Note: database data accumulates, so month-N size is roughly N times the monthly figure.

## 4. AI cost in credits per month `[ESTIMATE from verified credit prices]`
| Tier | `deepseek-v4-flash` | `gemma-4-31b-it` | `qwen3.5-397b` |
|---|---|---|---|
| T0 | 0.06 | 0.13 | 1.03 |
| T1 | 0.58 | 1.26 | 10.26 |
| T2 | 5.76 | 12.6 | 102.6 |
| T3 | 57.6 | 126 | 1,026 |
Formula: input tokens (M) x input credits + output tokens (M) x output credits. The dollar value of one credit is `[UNVERIFIED]`. The Responses API documents a per-request `cost` field in US dollars ([Responses create](https://docs.adaptionlabs.ai/api/resources/responses/methods/create/)), so the POC can measure real dollar cost per parse if you use that endpoint; whether the chat completions endpoint reports cost was not verified.
Takeaway `[ESTIMATE]`: the model choice changes AI cost by about 18x between the cheapest and largest model listed here, so pick the cheapest model that passes the accuracy test.

## 5. Infrastructure cost by tier `[ESTIMATE using verified prices]`
| Tier | Supabase | Vercel | Infra total (excl. AI) | Notes |
|---|---|---|---|---|
| T0 Demo / hackathon | Free ($0) | Hobby ($0) | **$0** | 10 MB/month fits easily. Requires manual keep-alive (DEPLOYMENT_RESEARCH.md); no cron health route. Non-commercial only |
| T1 Pilot, 10 shops, non-commercial trial | Free ($0) for about 4-5 months before 500 MB | Hobby ($0) | **$0** | Still no backups on Free. 162k invocations is within 1M |
| T1 Pilot with paying shops | Pro $25 (no pausing, daily backups) | Pro $20 | **about $45** | Hobby is not allowed for commercial use |
| T2 Early, 100 shops | Pro $25. 1.05 GB per month; 8 GB included, reached after roughly 7-8 months, then $0.125/GB | Pro $20. 1.62M invocations; about 0.62M over Hobby's 1M, about $0.37 at $0.60/M if credit is exhausted | **about $45-50** | Active CPU and memory charges not estimated `[UNVERIFIED]` |
| T3 Growth, 1,000 shops | Pro $25 + disk: about 10.5 GB/month cumulative, so about $0.31 extra in month 1 and growing roughly $1.30 more per month | Pro $20 + invocations: 16.2M x $0.60/M is about $9.7 before the $20 credit | **about $55-70 in year 1 plus compute upgrades** | A larger Supabase compute size may be needed; its price was not checked `[UNVERIFIED]` |
PITR (+$100/month) is **not** assumed in any tier. It becomes worth considering once real shop data is held.

## 6. Totals (infra + AI), illustrative `[ESTIMATE]`
| Tier | Infra | AI (cheapest listed model, credits) | AI (largest listed model, credits) |
|---|---|---|---|
| T0 | $0 | 0.06 | 1.03 |
| T1 | $0 (trial) or about $45 | 0.58 | 10.26 |
| T2 | about $45-50 | 5.76 | 102.6 |
| T3 | about $55-70+ | 57.6 | 1,026 |
Add the credit-to-dollar rate once known. Free allowance for new Adaption accounts `[UNVERIFIED]`.

## 7. Cost drivers and levers
| Driver | Effect | Lever |
|---|---|---|
| AI model choice | Up to about 18x | Choose by eval results, not by size |
| Prompt length (few-shot) | Input tokens scale linearly | Keep 4-6 short examples; cache-priced input exists on some models (cached credits in the Models table) |
| Duplicate AI calls | Cost and rate-limit exposure | Retry once only (PRD 8.1); don't re-parse on every edit |
| Pause/backup needs | $25 jump when Free becomes unsafe | Only upgrade when real data is held |
| Vercel Hobby limits | Hard cap; wait 30 days | Stay non-commercial for the demo |
| Email limits | 2 auth emails/hour built-in | Custom SMTP free tier |

## 8. What is NOT estimated
Payments, WhatsApp Business API, GST, delivery, SMS, custom domains (Supabase custom domain add-on is $10 per domain per month on Pro, per pricing page), analytics, Supabase compute upgrades, taxes/currency conversion, developer time. These are out of PRD scope or unresearched.

## 9. Hackathon budget `[ESTIMATE]`
Everything required for the 48-hour build and the submission can run on free plans ($0 infra). The only possible spend is optional: Supabase Pro ($25) if you want daily backups and no pausing during the judging period, and AI credits if the free allowance is insufficient `[UNVERIFIED]`.
