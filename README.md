# CaptureMoments V3.2 — AWS-Powered Photographer Booking System

Book trusted photographers across 9 Indian cities for 10 kinds of events —
weddings to college fests — with a calm, premium, zero-pressure flow:
**join the waiting list for ₹0, pay the 20% advance only after a
photographer is actually assigned to you.**

V3.2 is a live-QA fix release of V3.1 (itself a QA-fix release of V3) (itself a serious rebuild of V2): a rich catalogue (bios, languages,
equipment, packages, portfolios, reviews, availability calendars), a
hardened zero-dependency backend, an admin dashboard with revenue
analytics, and a full test suite — while staying a folder you can unzip
and run in two steps.


> **V3.2 live-QA fixes:** hero collage no longer overlaps the headline or
> search bar at any width; profile column no longer runs under the sticky
> booking card; profile defaults to Basic (the advertised from-price);
> review counts labelled honestly (verified ratings vs written reviews)
> with distribution bars rendering filled; no demo passwords anywhere in
> the UI; nested interactive elements removed; compare/favourite always
> visible; lightbox arrows inset; rating ties break by review count;
> same-day bookings blocked (tomorrow onwards, UI + backend); "Goa, Goa"
> fixed; 3 cards per row on desktop; footer support/legal links.
>
> **V3.1 QA fixes:** admin assign now validates the photographer exists
> (invented names rejected, HTTP 400); re-assigning an already-confirmed
> booking is blocked (HTTP 409, no duplicate timeline/notification);
> dotfile/sensitive paths (`/.env`, `/.git/...`) return 404 instead of
> the SPA fallback; faint-text contrast raised to WCAG AA in light and
> dark mode; clearer name-length validation message.

---

## Run it (2 steps, Windows)

1. Unzip this folder anywhere (Desktop is fine).
2. Double-click **`start.bat`** — your browser opens `http://localhost:3000`.

That's it. No `npm install`, no build step: the app uses only built-in
Node.js (install Node 18+ from [nodejs.org](https://nodejs.org) if you
don't have it).

> **First account = Admin.** The first account you register becomes the
> Admin (that's you). Register with your own email and a password only
> you know, before showing the app to anyone. Never share it in chat.

Manual alternative:

```bash
node server.js        # then open http://localhost:3000
npm test              # run the full API test suite
```

---

## How booking works

1. **Discover** — browse 12 photographers across Tirupati, Hyderabad,
   Bengaluru, Chennai, Mumbai, Jaipur, Udaipur, Kochi and Goa. Filter by
   city, event type and budget; sort by rating, price or reviews; save
   favourites.
2. **Check the profile** — bio, specialties, languages, equipment,
   response time, Basic/Standard/Premium packages, portfolio with
   captions, verified reviews with a rating breakdown, and a live
   availability calendar of already-booked dates.
3. **Request a booking** — pick package, event, date(s) and venue.
   Status: **Waiting List**. You pay **₹0 now**. Double-booking is
   impossible: overlapping dates for the same photographer are rejected
   by the server (HTTP 409), including multi-day ranges.
4. **Admin assigns** — from the Admin dashboard, the photographer is
   assigned and the booking becomes **Confirmed**. Only now does the
   **20% advance** become due; the 80% balance is payable before the
   event. A notification is recorded (SNS email in the AWS deployment).
5. **Track everything** — customers see their bookings with a status
   timeline, and can look up any booking by its id (`CM-2026-XXXX`).
6. **Cancel fairly** — cancellation is allowed only after confirming the
   photographer has been informed. The server enforces this (HTTP 400
   otherwise) and the dates are released immediately.
7. **Review honestly** — reviews open only after a confirmed/completed
   booking with that photographer, one review per booking. No fake
   reviews, ever.

---

## What's inside

| Path | What it is |
|---|---|
| `server.js` | Zero-dependency Node API + static server (~1,000 lines): scrypt password hashing, HMAC session tokens with expiry, auth rate limiting, input validation/sanitisation, security headers, CloudWatch-style JSON request logs, atomic JSON DB writes, ETag/cache-aware static serving |
| `seed.js` | The catalogue: 9 cities, 10 events, 12 photographers with bios, languages, equipment, response times, 3 packages each, 8-frame portfolios, 48 seed reviews, rating distributions and pre-booked availability dates |
| `public/` | Frontend (served by `server.js` locally; S3 + CloudFront on AWS) |
| `data/db.json` | Local database — users, bookings, reviews, notifications. Created automatically, git-ignored, never commit it |
| `db/schema.sql` | Amazon RDS MySQL schema mirroring the local data 1:1, with constraints that enforce the business rules in the database itself |
| `tests/test.js` | End-to-end API tests: spawns the real server on a temp database and runs 100+ assertions over HTTP |
| `start.bat` | Double-click launcher for Windows (opens `localhost:3000`) |
| `.env.example` | Every environment variable, documented. Copy the names, never commit real secrets |

### API summary

```
GET  /api/health                          service, version, time
GET  /api/meta                            cities (with counts), events, stats
GET  /api/photographers?city=&event=&q=&maxBudget=&sort=&favOnly=
GET  /api/photographers/:id               full profile + reviews + calendar
POST /api/auth/register                   first user = ADMIN
POST /api/auth/login
GET  /api/auth/me                         (Bearer token)
POST /api/bookings                        -> WAITING_LIST, advanceDueNow: 0
GET  /api/bookings                        my bookings
GET  /api/bookings/search?id=CM-2026-XXXX
POST /api/bookings/:id/cancel             requires photographerInformed: true
POST /api/photographers/:id/reviews       confirmed/completed bookings only
GET  /api/admin/stats                     waiting/confirmed/revenue/advance due,
                                          by status, by city, revenue by month
GET  /api/admin/bookings                  all bookings
POST /api/admin/bookings/:id/assign       -> CONFIRMED + SNS notification
POST /api/admin/bookings/:id/complete     -> COMPLETED, opens review invite
GET  /api/admin/notifications             simulated SNS log
```

Errors are always `{ "error": "..." }` with honest status codes:
400 validation · 401 sign-in required · 403 forbidden · 404 not found ·
405 wrong method · 409 conflict (double-booking, duplicate review…) ·
429 too many auth attempts.

---

## AWS architecture (Cloud Practitioner mapping)

| Layer | Local now | On AWS | Why that service |
|---|---|---|---|
| Frontend + photos | `public/` via Node | **S3 + CloudFront** | Cheap static hosting, CDN caching near users, HTTPS |
| Backend API | `node server.js` | **EC2** (Node behind Nginx, PM2) | Full control of the runtime; zero dependencies = trivial deploy |
| Database | `data/db.json` | **RDS MySQL** (`db/schema.sql`) | Managed backups, Multi-AZ option, constraints enforce rules |
| Notifications | Notification log | **SNS + Lambda** | Booking-confirmed email/SMS without running a mail server |
| Access control | ADMIN/CUSTOMER roles | **IAM** roles, least privilege | EC2 role can publish to one SNS topic, read one secret — nothing more |
| Secrets | Environment variables | **Secrets Manager** | DB password + token secret never in code or git |
| Monitoring | JSON console logs | **CloudWatch** Logs + Alarms | Searchable logs, alarm on 5xx spikes / CPU |
| Cost control | Free locally | **Billing Alarm + Budgets** | Alert *before* the bill surprises you |

### Deploy order (and why)

1. **Billing Alarm / Budget first** — cost guardrails before any resource exists.
2. **IAM** — roles for EC2 (SNS publish, Secrets Manager read), no root usage.
3. **RDS MySQL** — private subnets, security group allowing only the EC2
   security group on 3306. Run `db/schema.sql`, seed the catalogue.
4. **EC2** — Node 20, clone the repo, set env vars from Secrets Manager,
   run under PM2 behind Nginx; security group: 80/443 from the world,
   22 from your IP only.
5. **S3 + CloudFront** — upload `public/`, point the frontend's API base
   at the EC2/ALB endpoint, enable HTTPS and compression.
6. **SNS + Lambda** — topic for booking events; Lambda formats and sends
   the customer email; subscribe your own email first to verify.
7. **CloudWatch** — ship the JSON logs, alarm on errors and on the
   Billing metric.

### ⚠️ Cleanup warning (avoid surprise charges)

After the demo/viva, in this order: **stop or terminate the EC2
instance, delete the RDS instance (skip the final snapshot if you don't
need the data), empty and delete the S3 bucket, disable the CloudFront
distribution, and delete the SNS topic + Lambda.** RDS and EC2 bill by
the hour even when idle. Keep the Billing Alarm until everything is gone.
Never paste AWS access keys, the RDS password or your admin password
into chat, git, or screenshots.

---

## Viva talking points

- **"Why is the advance ₹0 at booking time?"** — Trust. The customer
  risks nothing until a real photographer is assigned; the 20% advance
  then protects the photographer's date. The rule is enforced in the
  backend (`advanceDueNow` is derived from status), not just hidden in UI.
- **"How do you prevent double-booking?"** — Server-side date-range
  overlap checks against both the photographer's pre-booked calendar and
  every non-cancelled booking; on RDS it runs in a transaction with
  `SELECT … FOR UPDATE`. Overlapping requests get HTTP 409.
- **"How are passwords stored?"** — scrypt with a per-user random salt
  (memory-hard, brute-force resistant), timing-safe comparison, plain
  text never stored or logged. Sessions are HMAC-SHA256 signed tokens
  with a 7-day expiry.
- **"How do reviews stay honest?"** — Only a CONFIRMED/COMPLETED booking
  with that photographer can review, one review per booking — enforced
  in code locally and by a `UNIQUE (booking_id)` constraint in MySQL.
- **"Why zero dependencies?"** — Nothing to install, nothing to break,
  tiny attack surface, and the EC2 deploy is "copy folder, run node".
  It also proves the HTTP/auth/validation fundamentals instead of hiding
  them inside a framework.
- **"What scales first?"** — Static traffic moves to S3+CloudFront
  (nearly free), the API is stateless so EC2 can sit behind an ALB with
  an Auto Scaling group, and RDS handles the data with read replicas if
  catalogue reads ever dominate.
- **"How do notifications work?"** — Every booking transition writes a
  notification record (the SNS outbox pattern). Locally the admin sees
  the log; on AWS SNS + Lambda delivers email/SMS from the same events.
- **"How do you control cost?"** — Billing Alarm and Budget created
  *before* resources, free-tier-sized instances (t3.micro), and a
  documented cleanup order. Monitoring is CloudWatch Logs + Alarms fed
  by the app's structured JSON logs.

---

## Notes for the owner

- Your data lives in `data/db.json` — back it up before experimenting,
  delete it to reset the app to a fresh state (next registration becomes
  Admin again).
- Photographer photos are Unsplash URLs; on AWS they'd be your own S3
  objects served through CloudFront.
- This is a college-project build: payments are represented as amounts
  due (advance/balance), not processed through a payment gateway.
