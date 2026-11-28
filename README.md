# OctaPlaces: Google Business Profile command center

OctaPlaces is a self-serve SaaS for businesses and agencies to manage every Google Business Profile they run:
reviews and AI auto-replies, bulk photos and posts, keywords, a profile score with fix-it steps,
Profile Guardian alerts, team roles, notifications, and plan-based billing. Global from day one:
English and Arabic (right-to-left) at launch, local currencies, and per-branch time zones.

## What's in the MVP

| Area | Where |
| --- | --- |
| Signup, workspaces, 14-day no-card trial | `src/app/(auth)`, `src/lib/services/workspace.ts` |
| Roles (Owner, Admin, Manager, Responder, Viewer) + per-location access | `src/lib/rbac.ts`, `/app/team`, invites at `/invite/[token]` |
| "Connect Google" OAuth, location import, review sync | `src/lib/google/*`, `src/app/api/google/*`, `src/lib/services/sync.ts` |
| Unified inbox, reply, AI draft, preset reply | `/app/inbox` |
| Auto-reply: AI writes, or AI classifies then sends the category's preset reply; approval and delay per rule | `src/lib/ai/*`, `/app/auto-reply` |
| Bulk photos and posts to one, several or all branches (filter by group or city), scheduled in each branch's local time | `src/lib/services/publish.ts`, `/app/posts` |
| Keywords per location, AI suggestions or manual (tick box) | `/app/keywords` |
| Profile score (0-100) on Google's ranking factors with ranked fix-it tasks | `src/lib/score.ts`, `/app/score` |
| Profile Guardian: outside edits, Google-suggested edits, lost verification | `src/lib/services/sync.ts`, `/app/locations` |
| Notifications: per event, in-app/email, instant or digest, quiet hours | `src/lib/services/notify.ts`, `/app/notifications` |
| Plans, graduated per-location pricing, local currencies, price calculator | `src/lib/billing/*`, `/pricing`, `/app/billing` |
| Pluggable payments (manual provider now; Stripe/Paddle/Paymob later) | `src/lib/billing/payments.ts` |
| Activity log of every human and AI change | `/app/audit` |
| Performance per branch per day (all Google Performance API metrics), CSV export | `src/lib/services/insights.ts`, `/app/performance` |
| Monthly Google search terms, add any as a keyword | `/app/performance`, `/app/keywords` |
| Unlimited tracked short links and QR codes per branch and source, click reports by day, hour, city, device | `src/lib/links.ts`, `/l/[slug]`, `/app/links` |
| Full profile editing: name, categories, description, opening date, phones, website, status, address, service areas, regular/extra/holiday hours, book/order/reserve buttons, Google-suggested edits | `src/app/actions/profile.ts`, `/app/locations/[id]` |
| Attributes and social profile links (live list from Google per category) | `/app/locations/[id]/attributes` |
| Services with prices, food menus | `/app/locations/[id]/services` |
| Photo library: upload, recategorise, delete; customer photos | `/app/locations/[id]/photos` |
| Verification (text, call, email, postcard) and adding new branches to Google | `/app/locations/[id]/verification`, `/app/locations/new` |
| Instant alerts from Google via Pub/Sub | `src/app/api/google/pubsub`, `/app/notifications` |

Full list of what Google offers and what is built: [docs/GOOGLE_API_COVERAGE.md](docs/GOOGLE_API_COVERAGE.md).

Google closed the Q&A API (3 Nov 2025) and Business Messages chat (July 2024) to all apps, so the inbox
handles reviews now. WhatsApp, website chat and email are planned as extra inbox channels.

## Run it locally

Requires Node 20+ and PostgreSQL 14+.

```bash
cp .env.example .env          # then fill AUTH_SECRET and ENCRYPTION_KEY (openssl rand -base64 32)
npm install
npx prisma migrate dev        # creates the schema
npm run db:seed               # demo account: demo@octa.app / octa-demo-2026
npm run dev                   # http://localhost:3000
npm test                      # unit tests
```

Without Google credentials every workspace runs in **demo mode** with realistic sample locations and
reviews. Without `ANTHROPIC_API_KEY`, AI features use a built-in rule-based fallback.

## Going live

1. Google API access and OAuth: see [docs/GOOGLE_SETUP.md](docs/GOOGLE_SETUP.md).
2. Set `ANTHROPIC_API_KEY` for AI classification, replies and keyword suggestions (model set by `AI_MODEL`).
3. Schedule `GET /api/cron` every 15 minutes with `Authorization: Bearer $CRON_SECRET` (syncs reviews,
   runs auto-replies, publishes scheduled posts, expires trials).
4. Choose a payment gateway and add a `PaymentProvider` class in `src/lib/billing/payments.ts`.
5. Plug an email sender into `deliverEmail` in `src/lib/services/notify.ts`.

## Adding a language

Copy `messages/en.json` to `messages/<code>.json`, translate, and add the code to `LOCALES` in
`src/i18n/config.ts` (and to `RTL_LOCALES` if it is right-to-left). Missing keys fall back to English.

## Owner admin panel

Platform staff open `/admin` (anyone listed in `PLATFORM_ADMIN_EMAILS`, or made admin inside the panel):

- **Pricing & trial:** edit each plan's prices, location limits and AI reply allowance, the yearly discount and the free trial. Saved in the database (`PlatformSetting`), applied right away to the pricing page, checkout and new trials.
- **Clients:** search and filter every workspace, add a client (with an owner invite link), change plan, status, billed locations and dates, mark agencies, extend trials.
- **Activity log:** every admin change.

The Agency plan is only offered to workspaces marked as agencies.
