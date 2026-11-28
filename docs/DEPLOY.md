# Deploying OctaPlaces to octaplaces.com

Recommended setup: **Vercel** (app hosting, HTTPS and the 15-minute scheduled job) and **Neon** (managed PostgreSQL).
Both have dashboards and connect directly to the GitHub repository, so every merge to `main` deploys automatically.

| Piece | Service | Plan |
| --- | --- | --- |
| App + cron | Vercel | Pro (about $20/month). Hobby is for non-commercial use and only allows daily cron jobs. |
| Database | Neon | Free to start, Launch plan when you have paying customers. Pick the region closest to most customers (e.g. AWS Frankfurt for the Middle East and Europe). |
| Email (later) | Resend | Free to start. |

## 1. Database (Neon)

1. Sign up at https://neon.tech with GitHub and create a project called `octaplaces`.
2. Copy the connection string. Turn **off** "Connection pooling" in the connect dialog so it is the direct URL
   (needed for migrations). It looks like `postgresql://user:password@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`.

## 2. App (Vercel)

1. Sign up at https://vercel.com with GitHub, choose **Add New → Project**, and import `bfahmy-create/Octa-GBP-Management-Saas`.
2. Framework is detected as Next.js. Keep the defaults; the `vercel-build` script runs database migrations and then builds.
3. Under **Environment Variables** add:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Neon connection string from step 1 |
| `APP_URL` | `https://octaplaces.com` |
| `AUTH_SECRET` | random, `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | random, `openssl rand -base64 32` (keep it safe: losing it means clients must reconnect Google) |
| `CRON_SECRET` | random, `openssl rand -hex 24` (Vercel sends it to `/api/cron` automatically) |
| `GOOGLE_CLIENT_ID` | from Google Cloud project `octa-516116` |
| `GOOGLE_CLIENT_SECRET` | from the downloaded OAuth client JSON |
| `ANTHROPIC_API_KEY` | optional; without it the rule-based fallback is used |
| `PAYMENT_PROVIDER` | `manual` |
| `PLATFORM_ADMIN_EMAILS` | your own login email, so you can open `/admin` (pricing and all clients) |

4. Click **Deploy**. Optionally load demo data once from your computer: `DATABASE_URL=... npm run db:seed`.

## 3. Domain (DNS)

1. In Vercel: **Project → Settings → Domains**, add `octaplaces.com` and `www.octaplaces.com` (redirect www to the apex).
2. At the registrar where octaplaces.com was bought, add the records Vercel shows. Normally:

| Type | Name / Host | Value |
| --- | --- | --- |
| A | `@` | `76.76.21.21` |
| CNAME | `www` | `cname.vercel-dns.com` |

   Remove any existing "parking" A or CNAME records for `@` and `www`. Vercel issues the HTTPS certificate once DNS resolves
   (usually minutes, at most 48 hours). Always use the exact values Vercel displays if they differ.
3. Email: create `support@octaplaces.com` (the privacy policy and terms list it). Cheapest is the registrar's free email forwarding
   to your Gmail; Google Workspace or Zoho Mail if you want a real mailbox.

## 4. Google Cloud, after the domain is live

In project `octa-516116` (steps 1 and 2 were already done on 28 Nov 2026):

1. **APIs & Services → Credentials → OAuth client**: add authorised JavaScript origin `https://octaplaces.com` and redirect URI
   `https://octaplaces.com/api/google/callback`. Keep the localhost ones for development.
2. **OAuth consent screen / Branding**: home page `https://octaplaces.com`, privacy policy `https://octaplaces.com/privacy`,
   terms `https://octaplaces.com/terms`, authorised domain `octaplaces.com`.
3. **Search Console**: verify ownership of `octaplaces.com` with the same Google account (TXT record at the registrar). Google
   requires this before verifying the consent screen.
4. Submit the Business Profile API access request using `https://octaplaces.com` as the website.
