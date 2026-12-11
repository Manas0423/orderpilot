# DEPLOYMENT_RESEARCH.md — OrderPilot

**Research date:** 12 Dec 2026 | **Based on:** PRD v0.2 sections 14, 20, 22 | Documentation only; no application code or config was changed.
`[VERIFIED]` = read on the linked official page. `[ESTIMATE]` = my recommendation. `[UNVERIFIED]` = confirm during implementation.

---

## 1. Target architecture
One Next.js 16 app on Vercel (UI + API routes) -> Supabase (Postgres, Auth, RLS, SQL functions) and server-side calls to Adaption AI. No other infrastructure (PRD 9.6, 16).

## 2. Prerequisites `[VERIFIED]`
- Node.js 20.9 or newer, TypeScript 5.1 or newer; supported browsers Chrome/Edge 111+, Firefox 111+, Safari 16.4+ ([Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)).
- A public GitHub repository (PRD 22).

## 3. Vercel deployment
| Topic | Finding | Source |
|---|---|---|
| Plan | Hobby is free, for personal/non-commercial use; Vercel may disable Hobby deployments with or without notice | [Terms](https://vercel.com/legal/terms) `[VERIFIED]` |
| Limits relevant to PRD | 100 deployments/day, 45-minute builds, 1M invocations, function max duration 300 s (PRD AI timeout is 15 s, so it fits), 2 GB / 1 vCPU functions | [Limits](https://vercel.com/docs/limits), [Hobby plan](https://vercel.com/docs/plans/hobby) `[VERIFIED]` |
| Logs | Hobby runtime logs retained 1 hour | [Hobby plan](https://vercel.com/docs/plans/hobby) `[VERIFIED]` |
| Over limits | Cannot buy more on Hobby; in most cases wait 30 days; team can be paused | [Hobby plan](https://vercel.com/docs/plans/hobby), [Fair use](https://vercel.com/docs/limits/fair-use-guidelines) `[VERIFIED]` |
| Cron | Hobby: up to 100 jobs, minimum interval **once per day**, timing precision per hour (+/- 59 min); cron invokes Vercel Functions | [Cron usage](https://vercel.com/docs/cron-jobs/usage-and-pricing) `[VERIFIED]` |
| Pro | $20/month per developer seat, $20 usage credit | [Pricing](https://vercel.com/pricing) `[VERIFIED]` |

Environment variables to define in the Vercel project (names from the PRD; no values here): `ADAPTION_API_KEY`, `ADAPTION_MODEL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Do **not** define the Supabase service-role key in Vercel unless the PRD's fallback (10.6) is deliberately chosen. Never prefix secrets with `NEXT_PUBLIC_`.

### Recommended sequence `[ESTIMATE]`
1. Hour 0-3: create Vercel project from the GitHub repo and deploy a "hello world" so the public URL exists early (PRD roadmap CP1).
2. Set the Node version to 20.x or later in project settings.
3. Add env vars for Production and Preview separately.
4. Run POC T2 (Adaption call from a deployed function) on the preview URL.
5. Redeploy at every checkpoint (CP2-CP5). Stay below 100 deployments/day.
6. Final: verify the public production URL in a private browser window.

## 4. Supabase setup
| Topic | Finding | Source |
|---|---|---|
| Free project limits | 2 active projects, 500 MB DB, pause after 1 week inactivity | [Pricing](https://supabase.com/pricing) `[VERIFIED]` |
| Migrations/seed | Per PRD: SQL migrations, RLS, functions, seed script with `initial_stock` ledger rows | PRD 10, 20 |
| Auth emails | Built-in provider sends 2 emails/hour; configure custom SMTP to change | [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) `[VERIFIED]` |
| Production checklist | Supabase publishes a go-to-production checklist; Free backups are not downloadable from the dashboard | [Production checklist](https://supabase.com/docs/guides/deployment/going-into-prod) `[VERIFIED]` |

Steps `[ESTIMATE]`: create project -> apply migrations -> run seed -> run `inventory_integrity` (must return no rows) -> run RLS cross-shop test -> create demo user(s) -> note the project URL and publishable key for Vercel.
Region choice: pick the Supabase region closest to Vercel's function region and to users; region list and Vercel region defaults were not checked `[UNVERIFIED]`.

## 5. Keeping the live deployment alive
PRD 22 requires the deployment to stay live for the hackathon's required period (length `[unknown, set by organisers]`).
- Risk `[VERIFIED]`: Supabase Free projects are paused after 1 week of inactivity ([pricing](https://supabase.com/pricing)).
- Option A (free): a Vercel cron job (Hobby allows once per day) calling a lightweight route that runs a trivial read query. Whether such a query counts as activity for Supabase's pause rule is `[UNVERIFIED]`; test by watching the project over a week before the deadline.
- Option B: manually open the app and sign in every few days (simple, relies on discipline).
- Option C ($25/month): Supabase Pro never pauses ([pricing](https://supabase.com/pricing)).
- Also keep Adaption credits available and the Vercel Hobby team within its limits.

## 6. Backup and recovery
| Item | Finding / plan | Source |
|---|---|---|
| Free plan | No automatic backups, no PITR | [Pricing](https://supabase.com/pricing), [KB](https://supabase.com/kb/faqs/platform/free-plan-backups) `[VERIFIED]` |
| Supabase advice | Free projects should regularly export with the CLI `db dump` and keep off-site backups | [Backups guide](https://supabase.com/docs/guides/platform/backups) `[VERIFIED]` |
| CLI | `supabase db dump` runs `pg_dump` excluding Supabase-managed schemas; default dump has no data or custom roles; `--data-only`, `--role-only`, `--file`, `--remote` flags exist | [CLI reference](https://supabase.com/docs/reference/cli/supabase-db-dump) `[VERIFIED]` |
| Pro | Daily backups for 7 days; PITR add-on $100/month per 7 days retention | [Pricing](https://supabase.com/pricing) `[VERIFIED]` |

Recommended routine `[ESTIMATE]`:
1. Keep migrations and seed files in Git. They rebuild the schema and demo catalogue.
2. Before each demo and weekly: dump schema and data (two dumps, since the default has no data) to files stored outside Supabase (for example a private repo or cloud drive; do not store personal customer data in a public repo).
3. Once before submission: restore the dumps into a second free project and run `inventory_integrity` and the smoke test. Treat the backup as unproven until this works.
4. Ledger-based recovery: because `inventory_ledger` is append-only, inventory totals can be recomputed from the ledger; the integrity view shows mismatches (PRD 10.4).
Recovery targets `[ESTIMATE]`: for the hackathon, losing up to one week of demo data is acceptable (Free plan has no better option); for real shops move to Pro and consider PITR.

## 7. Security configuration checklist (from PRD 14)
- Secrets only in server env vars; `.env.local` git-ignored; `.env.example` with placeholders.
- No service-role key in browser code or in Vercel runtime by default.
- RLS enabled on all tables; cross-shop test passes (AC-12).
- Use synthetic customer messages (Adaption data policy `[UNVERIFIED]`).
- Check the built client bundle for secrets before submission.

## 8. Pre-submission checklist (maps to PRD 22)
| Item | Check |
|---|---|
| Public GitHub repo | Opens without login; no secrets in history |
| README | Setup, env var names, seed steps, AI approach, limitations |
| Live URL | Works in a private window; demo user available |
| Vercel plan | Hobby only for non-commercial hackathon use |
| Supabase | Not paused; seeded; integrity view empty |
| Adaption | Key valid; credits available; fallback manual builder works |
| Backup | Latest dump stored off-site and restore tested once |
| Maintenance | Reminder set for the required period; keep-alive chosen (Section 5) |
| Demo video / pitch / Q&A | Per PRD 22 |

## 9. Open items
1. Required length of the maintenance period (organiser rules).
2. Whether a daily cron read keeps a Free Supabase project from pausing.
3. Adaption credits and rate limits on the demo account.
4. Region selection for Supabase and Vercel.
5. Whether `pg_trgm` is enabled on the Free plan.
