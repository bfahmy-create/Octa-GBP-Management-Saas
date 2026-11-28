# Google Business Profile API coverage

Everything a business can fill in on its Google profile through Google's APIs, and where it is in OctaPlaces.
Status: **Done** (built and tested in demo mode), **Hotels only** (built by Google for lodging only), **Not possible** (Google offers no API).

## Profile (branch page → Info and hours)

| Field | Google API | Status |
| --- | --- | --- |
| Business name | Business Information `title` | Done (warns that keywords can get a profile suspended) |
| Primary and up to 9 additional categories, searched from Google's list | Business Information `categories`, `categories.list` | Done |
| Description (750 characters) | `profile.description` | Done |
| Opening date | `openInfo.openingDate` | Done |
| Open / temporarily closed / permanently closed | `openInfo.status` | Done |
| Primary phone and 2 extra phones | `phoneNumbers` | Done |
| Website | `websiteUri` | Done (optionally replaced with a tracked link) |
| Address, or hide it for a service-area business | `storefrontAddress` | Done |
| Service areas (cities, districts, postcodes) | `serviceArea` | Done (adding new areas needs `GOOGLE_MAPS_API_KEY`) |
| Opening hours | `regularHours` | Done |
| More hours (delivery, takeaway, breakfast, senior hours… depending on category) | `moreHours`, category `moreHoursTypes` | Done |
| Holiday and special hours | `specialHours` | Done |
| Book, online appointment, reserve a table, order food, delivery, takeaway, shop online buttons | Place Actions `placeActionLinks` | Done |
| Store code and labels (internal) | `storeCode`, `labels` | Done |
| Google-suggested edits: see them, keep yours or accept Google's | `getGoogleUpdated` | Done (name, phone, website, description, hours; address and category are re-entered on the form) |
| Review and Maps share links, QR codes | `metadata.newReviewUri`, `metadata.mapsUri` | Done |

## Attributes (branch page → Attributes and social)

| Field | Google API | Status |
| --- | --- | --- |
| Social profiles (Facebook, Instagram, LinkedIn, TikTok, X, YouTube, Pinterest) | URL attributes | Done |
| Links (menu, order ahead, reservations, appointment) | URL attributes | Done |
| Accessibility, amenities, payments, parking, service options, crowd, "from the business" (women-owned and so on), languages | `attributes`, `updateAttributes` | Done: the list comes live from Google for each category, so new attributes appear automatically |

## Services, menu and products (branch page → Services)

| Field | Google API | Status |
| --- | --- | --- |
| Services Google suggests for the category, with description and price | `serviceItems.structuredServiceItem` | Done |
| Custom services | `serviceItems.freeFormServiceItem` | Done |
| Food menu: menus, sections, dishes, prices, dietary labels, spiciness | v4 `foodMenus` | Done (shown when Google allows menus for the category) |
| Products catalogue | none | Not possible: no API, only Google's own editor |

## Photos (branch page → Photos)

| Feature | Google API | Status |
| --- | --- | --- |
| See all owner photos and customer photos | v4 `media.list`, `media/customers` | Done |
| Upload from device or link, with category (cover, logo, exterior, interior, team…) and caption | v4 `media:startUpload`, `media.create` | Done (large photos are resized in the browser) |
| Change a photo's category | v4 `media.patch` | Done |
| Delete owner photos | v4 `media.delete` | Done |
| Delete customer photos | none | Not possible: owners can only report them on Google Maps |
| Photo view counts | retired by Google | Not possible |

## Reviews, posts and performance

| Feature | Google API | Status |
| --- | --- | --- |
| Read reviews, reply, auto-reply | v4 `reviews` | Done (automatic posting needs the owner's explicit consent, as Google's policy requires) |
| Posts (update, offer, event, CTA) to one or many branches, scheduled | v4 `localPosts` | Done |
| Daily performance: all 11 metrics | Performance API | Done |
| Monthly search keywords | Performance API | Done |
| Per-post views and clicks | retired by Google | Not possible (tracked CTA links give clicks instead) |

## Verification and ownership (branch page → Verification)

| Feature | Google API | Status |
| --- | --- | --- |
| Verified / suspended / pending state (Voice of Merchant) | Verifications `VoiceOfMerchantState` | Done |
| Verify by text, call, email, postcard or instantly, and enter the code | Verifications `fetchVerificationOptions`, `verify`, `complete` | Done |
| Add a new branch to Google | Business Information `locations.create` | Done (Locations → Add a branch) |
| Delete or transfer a branch | `locations.delete`, Account Management | Not built on purpose: irreversible; done in Google's own tools |
| Managers and owners of a profile | Account Management `admins` | Not built: OctaPlaces has its own team roles; Google-side admins stay in Google |

## Alerts

| Feature | Google API | Status |
| --- | --- | --- |
| Instant alerts: new or edited review, Google update, customer photo, duplicate listing, verification change | Notifications API + Cloud Pub/Sub push to `/api/google/pubsub` | Done (needs a Pub/Sub topic, see docs/DEPLOY.md); without it, sync runs every 15 minutes |

## Not offered by Google to any app

| Feature | Why |
| --- | --- |
| Questions and answers | Q&A API shut down 3 Nov 2025 |
| Chat / Business Messages | Shut down July 2024 |
| Call history | Business Calls API shut down 2023 |
| Products | No API |
| Hourly data, visitor names or contact details | Google gives daily totals only, 2 to 3 days late, about 18 months back; tracked links give hourly clicks with approximate city |
| Hotel details (amenities, policies) | Lodging API, hotels only. Not built yet; can be added if hotel clients sign up |

## Limits to know

- Google allows about 10 profile edits per minute per branch; bulk edits are spread out.
- Changing the name, address or category can trigger re-verification. The form warns about this.
- Low-volume search keywords come back as "fewer than 15", not an exact number.
- Tracked-link clicks store time, approximate city/country, device, OS, browser and referrer. No IP address is stored.
