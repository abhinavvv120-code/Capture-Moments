# CaptureMoments V4.6 — AWS-Powered Photographer Booking System

> App version **4.6.0** (`package.json`, `GET /api/health`). Editorial reference redesign + transparent glass (see DESIGN-V46.md; earlier DESIGN-V45.md; earlier passes in DESIGN-V44.md / DESIGN-V43.md / DESIGN-V42.md). Deep R&D
> round 2: see `RESEARCH-ROUND-2.md` for market/AWS/performance/
> accessibility research and the decisions it drove.

Book trusted photographers across **9 Indian cities** for **10 kinds of
events** — weddings to college fests — with a calm, zero-pressure flow:

> **Join the waiting list for ₹0. Pay the 20% advance only after a
> photographer is actually assigned to you.**

- **12 photographers** · **9 cities** — Tirupati, Hyderabad, Bengaluru,
  Chennai, Mumbai, Jaipur, Udaipur, Kochi, Goa · **10 events** — Wedding,
  Engagement, Haldi/Mehendi/Sangeet, Birthday, Baby Shower, Housewarming,
  Corporate, College Fest, Portrait, Product Shoot
- Zero-dependency Node.js backend + static frontend. No `npm install`.
- Local JSON database today; Amazon RDS MySQL schema ready for AWS.

---

## ▶ Run it — 2 steps (Windows)

1. **Unzip** this folder anywhere (Desktop is fine).
2. **Double-click `start.bat`** — your browser opens
   **http://localhost:3000**.

That's it. You only need Node.js 18+ installed once from
[nodejs.org](https://nodejs.org). Keep the black `start.bat` window open
while you use the app; press `Ctrl+C` in it to stop the server.

> **⚠️ First account = Admin.** The very first account you register
> becomes the Admin (that's you, Abhinavvv). Register with your own email
> and a password only you know (**8+ characters**; common passwords are
> rejected), **before** showing the app to anyone.
> Never share that password in chat, screenshots, or GitHub.

Manual alternative (any OS):

```bash
node server.js        # then open http://localhost:3000
npm test              # run the full API test suite
```

Port busy? Start on another port: `set PORT=3001` then `node server.js`,
and open http://localhost:3001. See **`TROUBLESHOOTING.md`** for port,
password, secret, Git-pull, offline-photo and database recovery fixes.

---

## Honest status: tonight vs AWS later

| | Tonight (demo / viva) | Later (AWS phase) |
|---|---|---|
| Where it runs | **Your laptop only**, at `localhost:3000` | AWS cloud, public URL |
| Server | `node server.js` on your machine | EC2 instance |
| Database | `data/db.json` file on your laptop | RDS MySQL (`db/schema.sql`) |
| Frontend / photos | Served by Node from `public/` | S3 + CloudFront |
| Notifications | Notification log in Admin dashboard (simulated SNS) | SNS + Lambda email/SMS |
| Payments | Amounts shown as due (advance/balance) — **no real payment gateway** | Same, until a gateway is added |
| AWS account | **Not yet** — college creates it Mon 21 Dec 2026 | Deploy using `AWS-DEPLOY-PLAYBOOK.md` |

**Say this honestly in the viva:** *"The application is complete and
running locally tonight. The AWS architecture is designed and mapped
service-by-service; deployment starts when our college AWS account is
created on Monday. I will not claim it is live on AWS before it is."*
That honesty scores better than pretending.

---

## Features

**For customers**
- Browse/search 12 photographers; filter by city, event type, budget;
  sort by rating, price, or reviews; save **favourites**.
- **Compare** photographers side by side.
- Rich profiles: bio, specialties, languages, equipment, response time,
  Basic / Standard / Premium packages, portfolio with captions, verified
  reviews with rating breakdown, and an **availability calendar** of
  already-booked dates.
- **Dark mode** toggle, remembered on the device.
- Booking lookup by ID (`CM-YYYY-XXXX`), a status timeline, and a
  printable invoice/receipt view (amounts due only — no payment is taken).
- **Reschedule** a waiting/confirmed booking from My Bookings
  (confirmed moves need the photographer-informed confirmation,
  exactly like cancellation; changing days reprices from the locked
  package price). Change your password from the user menu — older
  sessions are revoked.

**Booking flow (the heart of the project)**
1. **Request** a booking → status **Waiting List**, pay **₹0 now**.
   Same-day bookings are blocked (tomorrow onwards, India time; at most
   7 days, starting within 2 years). Double-booking the same photographer
   on overlapping dates is rejected by the server (HTTP 409), including
   multi-day ranges, pre-booked seed dates and admin-blocked dates.
2. **Admin assigns** a photographer → status **Confirmed**. Only now is
   the **20% advance** due; the 80% balance is payable before the event.
   A notification is recorded (SNS email in the AWS deployment).
3. **Cancel fairly** — only after confirming the photographer has been
   informed; the server enforces this (HTTP 400 otherwise) and the dates
   are released immediately.
4. **Review honestly** — only after a confirmed/completed booking with
   that photographer (including the photographer actually assigned),
   one review per booking. No fake reviews.

**For the admin**
- **Admin dashboard**: waiting-for-assignment queue, all bookings,
  assign action, revenue & advance-due analytics (by status, by city,
  by event, revenue by city/month), and the notification log.
  **Photographer availability** panel to block leave dates (they merge
  into the public calendar). Marking a booking **completed** is
  API-only today (`POST /api/admin/bookings/:id/complete`).

**Under the hood**
- scrypt password hashing (per-user salt), 8+ character password policy,
  HMAC-signed session tokens with expiry, password change that revokes
  older sessions, auth rate limiting, strict input validation (over-long
  fields are rejected, not silently truncated), security headers.
- Atomic JSON DB writes; CloudWatch-style structured JSON request logs.
- End-to-end API tests (`tests/test.js`) spawn the real server and run
  472 assertions over HTTP, all passing at packaging. Run `npm test` to verify on your laptop.

---

## Architecture

```
Browser
   │
   ├── public/  (HTML/CSS/JS frontend)      →  AWS: S3 + CloudFront
   │
   └── server.js (zero-dependency Node API) →  AWS: EC2 (Nginx + PM2)
          │
          ├── data/db.json (local database) →  AWS: RDS MySQL (db/schema.sql)
          ├── seed.js (12 photographers, 9 cities, 10 events catalogue)
          └── notification log              →  AWS: SNS + Lambda
   IAM (least-privilege roles) · CloudWatch (logs/alarms) ·
   Billing Alarm + Budgets (cost control) · Secrets Manager (secrets)
```

| Layer | Local now | On AWS | Why that service |
|---|---|---|---|
| Frontend + photos | `public/` via Node | **S3 + CloudFront** | Cheap static hosting, CDN caching near users, HTTPS |
| Backend API | `node server.js` | **EC2** | Full control of runtime; zero dependencies = trivial deploy |
| Database | `data/db.json` | **RDS MySQL** (`db/schema.sql`) | Managed backups, constraints enforce business rules |
| Notifications | Admin notification log | **SNS + Lambda** | Email/SMS without running a mail server |
| Access control | ADMIN / CUSTOMER roles | **IAM** | Least privilege: EC2 can publish to one SNS topic, read one secret |
| Secrets | Environment variables | **Secrets Manager** | DB password + token secret never in code or git |
| Monitoring | JSON console logs | **CloudWatch** Logs + Alarms | Searchable logs, alarm on errors / CPU |
| Cost control | Free locally | **Billing Alarm + Budgets** | Alert *before* the bill surprises you |

Full step-by-step deployment: **`AWS-DEPLOY-PLAYBOOK.md`**.
Demo click-path: **`DEMO-SCRIPT.md`**. Viva prep: **`VIVA-QA.md`**.
Fixes when something breaks: **`TROUBLESHOOTING.md`**.

---

## What's inside

| Path | What it is |
|---|---|
| `server.js` | Zero-dependency Node API + static server: auth, bookings, admin, security, JSON logs |
| `seed.js` | Catalogue: 9 cities, 10 events, 12 photographers, packages, portfolios, seed reviews, pre-booked dates |
| `public/` | Frontend (Node locally; S3 + CloudFront on AWS) |
| `data/db.json` | Local database — users, bookings, reviews, notifications. Auto-created, **git-ignored, never commit it** |
| `db/schema.sql` | RDS MySQL schema mirroring the local data 1:1, with DB-level constraints |
| `tests/test.js` | End-to-end API tests (`npm test`, 472 assertions) |
| `TROUBLESHOOTING.md` | Port/password/secret/Git/offline/database recovery |
| `start.bat` | Double-click Windows launcher (opens `localhost:3000`) |
| `.env.example` | Environment variable names documented. Copy the names, never commit real secrets |

### API summary

```
GET  /api/health                          service, version, time
GET  /api/meta                            cities (with counts), events, stats
GET  /api/photographers?city=&event=&q=&maxBudget=&sort=&favOnly=
GET  /api/photographers/:id               full profile + reviews + calendar
POST /api/auth/register                   first user = ADMIN (password 8+ chars)
POST /api/auth/login
POST /api/auth/change-password            revokes older sessions
GET  /api/auth/me                         (Bearer token)
POST /api/bookings                        -> WAITING_LIST, advanceDueNow: 0
GET  /api/bookings                        my bookings
GET  /api/bookings/search?id=CM-2026-XXXX
POST /api/bookings/:id/reschedule         confirmed: informed confirmation required
GET  /api/bookings/:id/invoice            invoice data, amounts due (no tax invented)
POST /api/bookings/:id/cancel             requires photographerInformed: true
POST /api/photographers/:id/reviews       confirmed/completed bookings only
GET  /api/admin/stats                     waiting/confirmed/revenue/advance due
GET  /api/admin/bookings                  all bookings
POST /api/admin/bookings/:id/assign       -> CONFIRMED + notification
POST /api/admin/bookings/:id/complete     -> COMPLETED, opens review invite
GET  /api/admin/notifications             simulated SNS log
GET  /api/admin/photographers/:id/blocked-dates
POST /api/admin/photographers/:id/blocked-dates   block leave dates
DELETE /api/admin/photographers/:id/blocked-dates/:date
```

Errors are always `{ "error": "...", "code": "..." }` with honest status codes:
400 validation · 401 sign-in required · 403 forbidden · 404 not found ·
405 wrong method · 409 conflict (double-booking, duplicate review) ·
429 too many auth attempts.

---

## Safety rules (do not break these)

- **Never commit** `data/` (contains accounts/bookings), `.env`, any
  `jwt-secret*` file, or any secret — including the JWT/token secret.
  `.gitignore` already blocks them; don't force-add. Recovery steps are
  in `TROUBLESHOOTING.md` §5.
- **Never paste** your admin password, AWS root password, access keys, or
  RDS password into chat, git, or screenshots.
- If a secret ever appears in a screenshot or commit, **rotate it**
  (change it) — deleting the message is not enough.
- Your data lives in `data/db.json` — back it up before experimenting;
  delete it to reset the app (next registration becomes Admin again).
- Photographer photos are Unsplash URLs; on AWS they'd be your own S3
  objects served through CloudFront.

*College project build. Sample photographers/prices are demo data.
Payments are represented as amounts due, not processed.*
