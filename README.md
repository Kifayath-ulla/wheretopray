# wheretopray

Find mosques, dargahs, idgahs, musallas and prayer rooms, starting with Bengaluru. The app uses Next.js, TypeScript and Tailwind CSS, with MapLibre and OpenFreeMap tiles and on-device prayer time calculations using Adhan.

## Local development

```bash
npm ci
npm run dev          # http://localhost:3000
npm run lint
npm run typecheck
npm test
npm run build
npm start            # serve the production build locally
```

No credentials are needed to browse the bundled Bengaluru data. Copy `.env.example` to `.env.local` only to configure optional integrations:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Use an existing Supabase/PostGIS database instead of the bundled JSON. Leave both blank to use `data/places.json` and the local moderation queue. The local queue is not durable on serverless hosts. |
| `ADMIN_TOKEN` | Protects moderation at `/admin`. Use a strong private token for deployments, with the matching token configured in Supabase if enabled. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` | Optional Cloudflare Turnstile spam protection. Configure both to enable it. |
| `RATE_LIMIT_SALT` | Optional salt for hashing IPs in the submission rate limit. Defaults to the admin token when set. |
| `NEXT_PUBLIC_SITE_URL` | Optional base URL for canonical links and the sitemap. Defaults to `https://wheretopray.in`. |

## Cloudflare Workers deployment

Use Node.js 22.12 or newer and a **Workers Free** account. The Worker uses only Workers and static assets, with no paid bindings. Keep the account on Free and do not enable paid add-ons. The default OpenNext configuration does not use a shared incremental cache.

```bash
npm ci
npm run preview       # build and run locally on workerd, no account needed
npm run cf-typegen    # optional: generate local binding types
npm run deploy        # build and deploy, after confirming the account is on Workers Free
```

For non-interactive deploys, provide `CLOUDFLARE_API_TOKEN` with Workers Scripts edit permission and `CLOUDFLARE_ACCOUNT_ID` for the Free account. Provide the `NEXT_PUBLIC_*` values at **build time** so Next.js can inline them. Set `ADMIN_TOKEN`, `TURNSTILE_SECRET_KEY` (if enabled), and `RATE_LIMIT_SALT` (if used) as Worker secrets in the dashboard or with `npx wrangler secret put <NAME>`. Don't put these secrets in Next.js `.env*` files for a Cloudflare build; OpenNext can embed those files in the Worker. For local Workers previews use an ignored `.dev.vars` file for runtime secrets.

Configure the existing Supabase project with both public Supabase values and its matching admin token before opening the site to submissions. Apply `0022_moderation_queue_places.sql` before deploying this build with Supabase, so the moderation queue can fetch its linked places in one request. With no database, the Worker serves bundled places but rejects writes rather than acknowledging submissions it cannot keep. The local Node.js fallback still writes to `data/queue/submissions.json`.

To move `wheretopray.in`, first add it to Cloudflare DNS on the Free plan and check that existing MX, TXT and other non-web records were imported. In BigRock's domain settings, replace `dns1.bigrock.in` through `dns4.bigrock.in` with **the two nameservers shown in the Cloudflare zone Overview**. Keep the domain registered at BigRock. If DNSSEC is enabled, remove the old DS record at BigRock before changing nameservers and re-enable DNSSEC after cutover. Once the zone is active and the Worker is tested, replace the old web records (apex A `75.2.60.5` and `www` CNAME) by adding `wheretopray.in` and `www.wheretopray.in` as Worker Custom Domains. Remove any conflicting old web records in Cloudflare DNS; Cloudflare creates the new records and certificates.

## Routes

- **Find (`/`)**: one search for names, areas, pincodes and landmarks. List first on mobile; list and map together on desktop, sharing filters and results. Map code loads only when the map is shown. Use "Show more" below the list to expand nearby results from 2 to 5 to 10 km.
- **Qibla (`/qibla`)**: static bearing to the Kaaba from your location or a place. Live compass is opt-in and only offered after a working north-referenced sensor is detected.
- **Add (`/add`)**: one shared add/fix/timing form. Drop a pin, use GPS, or enter decimal coordinates without a map. Add a name, type, optional daily/Jumu'ah times, facilities and visitor access. `/submit` permanently redirects here. Every suggestion goes through moderation.
- **Admin queue (`/admin`)**: pending-first cards compare submitted fields to the current record, with expandable map pins and visible load/approve/reject errors. Facilities/type reports and timetable photos still need a manual update in Edit places before approval.
- **Directory (`/directory`, `/city/[slug]`)**: browse cities and find places by area.
- **Place details (`/place/[slug]`)**: directions first, today's community jamaat, calculated start times, known facilities and visitor access, corrections, place-anchored Qibla, map and sharing. Jumu'ah is shown on Fridays only.
- **Settings (`/settings`)**: calculation and Asr methods saved on your device for all places. Existing saved preferences are preserved.

The site includes an installable PWA manifest, plus `/sitemap.xml` and `/robots.txt`. Directions open public Google Maps URLs built from place coordinates. They need no API key and incur zero Google spend. The app does not use or store Google Places content.

## Data and moderation

The bundled data combines OpenStreetMap (ODbL), Overture Maps Places (CDLA-Permissive-2.0 / ODbL), Wikidata (CC0) and GeoNames (CC BY 4.0). Every record keeps `source`, `source_id` and `last_verified`. Community submissions and corrections are reviewed before publication, with a honeypot, rate limits and optional Turnstile verification.

To refresh source files locally, `npm run import:osm` imports OpenStreetMap data with Overpass, `python3 scripts/fetch_overture.py` fetches Overture data (requires PyArrow), and `python3 scripts/merge.py` deduplicates and writes `data/places.json`. See [the Waqf data request](docs/waqf-request.md) for sources that require formal permission.

## Optional browser regressions

With the local app running, run `npx playwright install chromium` or set `CHROMIUM_PATH` to a local browser. Set `BASE_URL` to the local app URL.

- `node scripts/desktop-near-me-test.mjs` checks desktop location and pincode flows.
- `node scripts/explore-results-test.mjs` checks the unified search, shared map/filter state, lazy map loading, location denial, lookup/data errors and empty states at 390px and 1440px.
- `node scripts/mobile-list-results-test.mjs` checks that every counted result is reachable on both sizes, with filter and distance resets.
- `npm run test:qibla` checks Qibla.
- `node --test scripts/submission-retry-test.mjs` checks offline/HTTP retries and stable idempotency keys at both add URLs (including the legacy redirect). Run without Turnstile keys. Submission requests are intercepted and nothing is stored.
- `BASE_URL=http://127.0.0.1:3105 node scripts/contribution-flow-test.mjs` exercises typed coordinates and offline retry at 390px with WebGL and geolocation disabled, then correction GPS races and moderation at 1440px. Run against bundled data without Turnstile keys. Submission and review writes are intercepted. Add `TIMED_PLACE_URL=http://127.0.0.1:3119/place/qa-timed-masjid` to cover the Changed entry point using a separate local test instance with a Fajr time seeded for that listing.
- `node --test scripts/route-theme-test.mjs` checks the theme on error responses and watches for hydration errors on About and Coverage gaps. Run against `npm run build` then `npm start`.
