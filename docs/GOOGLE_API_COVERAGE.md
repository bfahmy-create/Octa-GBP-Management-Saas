# Google Business Profile API coverage

This lists what Google's Business Profile APIs offer to third-party apps and where each one lives in OctaPlaces.
Status: **Done** (built and tested in demo mode), **Planned** (possible, not built yet), **Not possible** (Google does not offer it).

| Google capability | API | Status | Where in OctaPlaces |
| --- | --- | --- | --- |
| Link Google accounts by OAuth | OAuth 2.0, Account Management | Done | Locations, "Connect Google" |
| List accounts and locations | Account Management, Business Information | Done | Locations |
| Read profile: name, address, phone, website, categories, description, hours, holiday hours, open status, Maps and review links, place ID | Business Information | Done | Locations, branch page |
| Edit description, phone, website, regular hours, holiday hours, open/closed status | Business Information (PATCH) | Done | Branch page, "Edit profile" |
| Booking link (appointment button) | Place Actions | Done | Branch page |
| Detect outside edits, Google-suggested updates, lost verification | Business Information (metadata, `hasGoogleUpdated`) | Done | Profile Guardian on Locations |
| Read reviews and reply, edit or delete replies | Reviews (v4) | Done | Inbox, Auto-reply |
| Local posts: update, offer, event, CTA, to many branches, scheduled | Local Posts (v4) | Done | Posts |
| Upload photos by URL with a category | Media (v4) | Done | Posts (photo type) |
| Daily performance: Search/Maps and mobile/desktop views, calls, directions, website clicks, conversations, bookings, food orders, menu clicks | Performance API | Done | Performance (per branch, per day, CSV export) |
| Monthly search keywords and their impressions | Performance API (`searchkeywords`) | Done | Performance, Keywords (add with one click) |
| Click tracking on links shared from the profile | Not a Google API; OctaPlaces short links | Done | Links (per branch and per source, QR codes) |
| Attributes (e.g. Wi-Fi, wheelchair access, women-owned) | Business Information `attributes` | Planned | |
| Services and menus / price lists | Business Information `serviceItems`, food menus | Planned | |
| List, delete and reorder existing photos | Media (v4) | Planned | |
| Real-time notifications (new review, Google update) | My Business Notifications + Cloud Pub/Sub | Planned (sync runs every 15 minutes now) | |
| Verification of new locations | Verifications API | Planned | |
| Create new locations, change categories, address or name | Business Information | Planned (usually triggers re-verification, so it needs care) | |
| Lodging (hotel) details | Lodging API | Planned, hotels only | |
| Questions and answers | Q&A API | Not possible: Google shut it down on 3 Nov 2025 | |
| Chat / Business Messages | Business Messages | Not possible: Google shut it down in July 2024 | |
| Hourly data, visitor names or contact details | | Not possible: Google gives daily totals only, 2 to 3 days late, for about 18 months back | Tracked links give hourly clicks with approximate city |

## Notes

- Performance data is per location and per day. Google holds about 18 months; the first sync pulls all of it, later syncs pull the last 10 days.
- Search keywords are monthly. Terms with low volume come back as a threshold ("fewer than 15") instead of a number.
- Tracked-link clicks store time, approximate city/country, device, OS, browser and referrer. No IP address is stored. Bots are counted separately and left out of reports.
