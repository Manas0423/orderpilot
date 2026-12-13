# THIRD_PARTY_SERVICES.md — OrderPilot

**Research date:** 12 Dec 2026 | **Based on:** PRD v0.3 | Documentation only.
`[VERIFIED]` = from the linked official page. `[ESTIMATE]` = my judgement. `[UNVERIFIED]` = needs confirmation.

---

## 1. Service inventory
| Service | Purpose in PRD | Required for MVP? | Plan assumed | Env vars (names only) |
|---|---|---|---|---|
| Supabase | Postgres, Auth, RLS, SQL functions | Yes (P0) | Free | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable), server-only secret if used |
| Vercel | Hosting, API routes | Yes (P0) | Hobby | set in project settings |
| Adaption AI | Message extraction | Yes (P0) | Account credits `[UNVERIFIED allowance]` | `ADAPTION_API_KEY`, `ADAPTION_MODEL` |
| GitHub | Public repo (hackathon deliverable) | Yes | Free | none |
| Browser Web Speech API | Voice counter sale | P1 only | Free, built into browsers | none |
| Custom SMTP provider | Reliable login emails | Conditional (see 3) | Free tier | SMTP settings in Supabase dashboard |
| WhatsApp Business API, payments, GST, delivery, barcode | — | **No (FUTURE per PRD)** | — | — |

No other third-party service is required by the PRD. Anything not listed is out of scope.

## 2. Per-service details

### 2.1 Supabase
- Free plan: 2 active projects, 500 MB DB, 5 GB egress, 50,000 MAU, pause after 1 week inactivity, no automatic backups ([pricing](https://supabase.com/pricing)) `[VERIFIED]`.
- Secret handling: the service-role key bypasses RLS. PRD 10.6 keeps it out of the Vercel runtime by default.

### 2.2 Vercel
- Hobby limits are in TECHNOLOGY_RESEARCH.md section 5. Hobby is for personal/non-commercial use ([Terms](https://vercel.com/legal/terms)) `[VERIFIED]`.
- Runtime logs on Hobby last 1 hour ([Hobby plan](https://vercel.com/docs/plans/hobby)), so persistent AI logs belong in the `ai_extractions` table as the PRD specifies.

### 2.3 Adaption AI
- Facts and unknowns: TECHNOLOGY_RESEARCH.md section 3.1. API reference: [docs.adaptionlabs.ai/api](https://docs.adaptionlabs.ai/api).
- Redaction: PRD requires phone numbers to be stripped before the call; the retention/training policy is `[UNVERIFIED]`, so use synthetic messages.

### 2.4 Web Speech API (P1)
- Not a paid service. Support on target browsers/devices for `hi-IN`/`en-IN` is `[UNVERIFIED]` (PRD risk 8). I did not research it further because it is P1.

## 3. Notifications and email
**PRD has no notification feature.** The one email dependency is login.

| Option | Facts | Fit |
|---|---|---|
| Supabase built-in email | **2 emails per hour** per project on every plan ([Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)) `[VERIFIED]` | Risky for a demo where several judges or testers sign up in the same hour |
| Custom SMTP on Supabase | Custom SMTP is included on the Free plan ([pricing](https://supabase.com/pricing)); the hourly limit can then be configured ([Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)) `[VERIFIED]` | Fixes the limit; needs an SMTP provider |
| Resend (example provider) | Free: 3,000 emails/month, 100/day, 3 domains; SMTP relay and REST API available ([Resend pricing](https://resend.com/pricing)) `[VERIFIED]` | Fits a demo scale. Domain verification requirement `[UNVERIFIED]` |
| Password login (no email) | Not researched in detail `[UNVERIFIED]` | Possible way to avoid email limits; **changing the PRD's login method needs a PRD decision** |
| Create demo users in advance | Operational workaround, no service needed `[ESTIMATE]` | Simplest for a judged demo |

Recommendation `[ESTIMATE]`: pre-create the demo account(s) before submission; if open sign-up is shown to judges, configure custom SMTP. Both stay within the PRD.

**Future notification channels** (WhatsApp Business API, SMS) are FUTURE. Supabase SMS defaults to 30 messages/hour ([Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)) `[VERIFIED]`; WhatsApp pricing was **not** researched because it is out of scope.

## 4. Free-tier AI contingency providers
Not required. See TECHNOLOGY_RESEARCH.md section 3.2 (Gemini API, Groq). Using one would need an adapter module and a PRD update.

## 5. Vendor risk table
| Risk | Service | Impact | Mitigation |
|---|---|---|---|
| Project paused after 1 week inactivity | Supabase Free | Live demo fails | Manual operator keep-alive or upgrade for the judging period (DEPLOYMENT_RESEARCH.md) |
| No automatic backups | Supabase Free | Data loss | Manual `db dump` |
| 2 auth emails/hour | Supabase built-in email | Sign-up failures | Pre-created users or custom SMTP |
| Hobby is non-commercial; may be disabled without notice | Vercel | Takedown if used commercially | Fine for hackathon; Pro before charging customers |
| Unknown credits/rate limits | Adaption | Parse failures | POC T5-T7; manual builder fallback |
| Provider data policy unknown | Adaption | Privacy | Synthetic data only; phone redaction |
| Docs/pricing change | All | Stale numbers | Recheck before submission |

## 6. Accounts checklist (no code)
GitHub public repo; Supabase project (Free); Vercel project (Hobby) linked to repo; Adaption API key; optional SMTP provider account.
