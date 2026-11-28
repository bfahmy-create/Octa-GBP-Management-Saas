# Google Business Profile API setup

OctaPlaces needs its own Google Cloud project approved for the Business Profile APIs. Approval is done once,
by the OctaPlaces owner. Clients never touch Google Cloud: they click **Connect Google account** in OctaPlaces.

## 1. Google Cloud project

1. Create a project (e.g. "OctaPlaces") at https://console.cloud.google.com.
2. Use a Google account that owns or manages a **verified** Business Profile that has been active for
   60+ days (Google checks this during review).
3. Make sure OctaPlaces has a live website on its own domain with a privacy policy and terms of service.

## 2. Request API access

Submit the access request at https://developers.google.com/my-business/content/prereqs with the project
number. Until approved, the API quota is 0 requests/minute. Approval typically takes 1 to 4 weeks.

## 3. Enable these APIs (after approval)

- My Business Account Management API
- My Business Business Information API
- Google My Business API (v4: reviews, media, local posts)
- Business Profile Performance API
- My Business Verifications API

## 4. OAuth consent screen and client

1. OAuth consent screen: External, app name OctaPlaces, logo, support email, privacy policy and terms URLs,
   authorised domain = OctaPlaces's domain.
2. Scopes: `openid`, `email`, `https://www.googleapis.com/auth/business.manage`.
3. Credentials → Create OAuth client ID → Web application.
   Authorised redirect URI: `https://<your-domain>/api/google/callback`
   (and `http://localhost:3000/api/google/callback` for development).
4. Submit the app for **verification** (`business.manage` is a sensitive scope); until verified, users see
   an "unverified app" warning and you are limited to 100 test users.

## 5. Configure OctaPlaces

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `APP_URL` in the server environment. Never paste
secrets into chat or commit them. The first successful connection switches that workspace out of demo mode.
