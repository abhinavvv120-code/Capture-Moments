# CAPTUREMOMENTS V7

> **Deploy-ready package:** run with `start.bat` / `./start.sh` / `npm start`.
> - **8-member admin access:** [ADMIN-ACCESS.md](ADMIN-ACCESS.md)
> - **Purchase / money flow (simulated):** [PAYMENTS.md](PAYMENTS.md)
> - **Today laptop server, tomorrow AWS:** [LAN-AND-AWS.md](LAN-AND-AWS.md)
> - **Complete AWS deployment guide** (budget first, CloudFormation, S3 + CloudFront, EC2, RDS, SNS + Lambda, CloudWatch, teardown): [AWS-DEPLOYMENT.md](AWS-DEPLOYMENT.md)
> - **Deploy quick guide:** [DEPLOY.md](DEPLOY.md)

**Version: 7.0.0** — CAPTUREMOMENTS V7 · AWS + intro build · 22 Dec 2026 · photos v2: full-page CAPTURE MOMENTS introduction with floating letters and fluid scroll movement, dedicated `/login`, `/signup` and `/admin` pages (admin sign-in / access-denied / dashboard states), larger title-bar wordmark and body text, and the complete Amazon AWS layer (CloudFront + private S3, EC2 + IAM role, RDS MySQL, SNS + Lambda, CloudWatch, Budgets, Secrets Manager, VPC) implemented in `aws/` + `server/aws.js`, simulated locally and real when the environment is set — see [AWS-DEPLOYMENT.md](AWS-DEPLOYMENT.md). The footer shows the build marker so you can verify which copy is running. Original V7 notes: duplicate images removed (114 unique images across portfolio, occasions, hero and ribbon), login fixes (identity checks no longer consume the strict login rate limit; session cookie Secure only on HTTPS so localhost and tunnel both persist; login errors shown inside the dialog), 19 cities (9 home cities + Visakhapatnam, Vijayawada, Mysuru, Coimbatore, Indore, Lucknow, Kolkata, Ahmedabad, Pune, Delhi as service cities), sort menu is Rating / Price low-to-high / Price high-to-low (name and language remain in search), and profile pages open with a cover photo plus the full 8-photo portfolio gallery with lightbox. Existing `data/database.json` files are migrated in place on startup — users, bookings and reviews are preserved, so copy your old database into the V7 `data/` folder to keep accounts.

A local-first photographer booking capstone for India, built with Node.js and browser-native HTML, CSS and JavaScript. It runs without npm packages or an AWS account.

> All seeded photographers, reviews and portfolio descriptions are sample data for this student project. They do not represent real customers or verified businesses. The artwork fallback is illustrative and is not real photographer work.

## Quick start

Requirements: Node.js 18 or newer. There are no npm dependencies and no `npm install` step.

### Windows

1. Open the `capturemoments` folder.
2. Double-click `start.bat`, or run `node server/server.js` in a terminal.
3. Visit [http://localhost:3000](http://localhost:3000).

### macOS and Linux

```sh
cd capturemoments
chmod +x start.sh
./start.sh
```

Or run `node server/server.js` and open `http://localhost:3000` yourself. The server binds `0.0.0.0` by default and prints a LAN link (`http://<laptop-IP>:3000`) so teammates on the same Wi-Fi can open it — see [LAN-AND-AWS.md](LAN-AND-AWS.md). Copy `.env.example` to `.env` to set `PORT`, `ADMIN_EMAILS`, `JWT_SECRET` or `COOKIE_SECURE`. Do not commit `.env`. On the first run, if `JWT_SECRET` is unset, a random secret is generated in `data/.runtime-secret`, which is ignored by Git. The local database `data/database.json` is created and seeded automatically on first run; copy it somewhere safe as a backup after a demo.

**Admin access:** put up to 8 (or more) member emails in `ADMIN_EMAILS` in `.env` (comma-separated; `ADMIN_EMAIL` also works). Each member who registers with a listed email becomes ADMIN automatically, and an existing account is promoted on its next login. Only when the list is empty does the first registered account become the sole admin — so fill the list and register admins before sharing the link. Full steps: [ADMIN-ACCESS.md](ADMIN-ACCESS.md).

## What is included

- Occasion-first discovery, city/event/budget filters, sorting, favourites, compare (two or three), recently viewed profiles and a name/language search.
- Photographer profiles, package pricing, portfolio captions and keyboard-operated lightbox, sample reviews, and date availability.
- Booking requests begin at `WAITING_LIST`. Admin assignment changes a request to `CONFIRMED` and starts the 48-hour simulated-advance deadline. A missed deadline releases the photographer and puts the request back on the waiting list.
- Customer booking history, status timeline, cancellation and rescheduling, printable invoice view, conditional reviews and an admin dashboard with assignment, completion, blocked dates and notification records.
- Password hashing with Node's `crypto.scrypt`, signed HS256 sessions, logout revocation, password-change revocation, server-side validation, request limits and security headers.
- Sample-data notice in the footer and admin panel. Ratings and counts are computed from review records; package and card prices come from the same Basic package record.

There is no payment gateway, email delivery, public photographer onboarding, production identity checking or real SNS connection. The customer's "Record advance (simulated)" button and the admin advance button record a simulated event only — no real money moves. Where money would go in a real business (Razorpay/Stripe into the business bank account) is explained in [PAYMENTS.md](PAYMENTS.md).

In this sample dataset, **Verified** means an admin has reviewed the photographer's identity and portfolio. The seeded `verified` values are illustrative only and do not mean any real person or work was reviewed.

## Project structure

```text
capturemoments/
├── start.bat, start.sh, package.json, .env.example, .gitignore, README.md, schema.sql
├── server/       HTTP server, routing, validation, auth, clock, JSON store, bookings and notifications
├── data/         seed.js and portfolio metadata in photos.json
├── public/       index.html, css/, js/, assets/ and optional photos/<photographer-id>/ files
├── tools/        sizes.js and check-photos.js
└── tests/        built-in node:test suites
```

`server/db.js` serializes writes within the running process and replaces the JSON file via a temporary file and rename. It is a teaching store, not a multi-instance or high-traffic database. The store includes a schema version so incompatible data fails clearly.

## Performance choices

- The application uses only Node built-ins and browser features. There is no framework, dependency tree, build step or third-party runtime bundle.
- Static files use ETags, cache headers and gzip. Images are lazy-loaded outside the hero and carry explicit dimensions. Missing files are hidden over a layered CSS artwork fallback with SVG grain.
- CSS and JavaScript are split into small purpose-based files. The hero scroll effect uses a single animation-frame loop while the hero is visible. Other entrance effects use `IntersectionObserver`.
- `prefers-reduced-motion` disables choreography and transitions; `prefers-reduced-transparency` removes glass blur. Glass is limited to floating controls and overlays.
- Local system font fallbacks are included. Google Fonts are optional; self-host Instrument Serif and Inter under `public/assets/fonts/`, then update the CSS `@font-face` rules and CSP font sources if you need reliable offline typography.
- Contrast ratios were computed from the design colors: ink/off-white 16.34:1, muted/off-white 6.36:1, red/off-white 7.00:1, white/ink 18.42:1, dark-mode text/charcoal 16.30:1 and dark accent/charcoal 6.80:1. At the chosen glass fill, black text over a worst-case black backdrop is 5.85:1 and dark-mode white text over a worst-case white backdrop is 19.69:1. Browser rendering, gradients and anti-aliasing still need visual QA.
- Run `node tools/sizes.js` to print measured raw and gzip bytes. The requested budgets are 60 KB CSS and 90 KB JavaScript, unminified; the command reports the current output and does not guess. Review actual browser image and layout behavior at the widths in the manual QA checklist.

## Photo records and licensing

`data/photos.json` describes eight image records per seeded photographer: filename, dimensions, caption, alt text and credit. Real image files belong at `public/photos/<photographer-id>/NN.webp` or `.jpg`. Run `node tools/check-photos.js` to report missing files and files over 400 KB. The current seeded records use sample descriptions and the interface falls back to procedural artwork when local files are absent. Do not use a real photographer's portfolio without permission and a clear credit. In AWS, store licensed originals and derivatives in private S3 and serve approved derivatives through CloudFront; the photographer or rights holder should control the source and license.

## Motion map

| Element | Trigger | Animated properties | Duration / easing | Reduced-motion fallback |
|---|---|---|---|---|
| Hero photo ribbon and wordmark | Passive scroll while hero is intersecting | `transform` with one rAF lerp loop | Continuous; eased inertia | Static artwork and wordmark |
| Headline lines | Page ready | `transform` | 320 ms ease-out expo; 80 ms line stagger | Visible immediately |
| Section and card reveals | Intersection observer | `transform`, `opacity` | 320 ms ease-out expo; up to 8 × 50 ms stagger | Visible immediately |
| Occasion card hover and image zoom | Pointer hover | `transform` | 320 ms or 520 ms ease-out expo | No movement |
| Button press | Pointer/key activation | `transform` | 180 ms spring | Instant state |
| Dialog | Open | `transform`, `opacity` | 320 ms spring | Instant open |
| Favourite heart | Toggle | `transform` | 320 ms spring | Instant state |
| Compare tray and toast | Show | `transform`, `opacity` | 320 ms spring | Instant show |
| Theme | Toggle | View transition where available, otherwise `opacity` | 320 ms | Immediate theme change |
| Occasion marquee | Continuous | `transform` | 54 second linear loop; pauses on hover | Static strip |

## Feature-to-AWS mapping

Primary region: **ap-south-1 (Mumbai)**. CloudFront is a global service; choose the origin and certificate configuration deliberately.

| Local capstone feature | AWS destination | Migration note |
|---|---|---|
| `public/` app and licensed portfolio derivatives | Private S3 origin + CloudFront | Keep the bucket private; use Origin Access Control and HTTPS. Attach cache policies and invalidations for releases. |
| Built-in HTTP server and API | EC2 | Put the Node process behind a TLS-terminating load balancer for a public production service; use a service manager and patch the OS. |
| Atomic JSON store | RDS for MySQL | Apply `schema.sql`, add migrations, transactions and indexes; do not copy the JSON file into production traffic handling. |
| Local simulated notification log | SNS + Lambda | Publish validated events to an SNS topic; subscribe a Lambda for email/workflow integration. Replace `server/notifier.js` and call it after committed booking changes. |
| App permissions | IAM | Use an EC2 instance profile with only required S3, SNS and CloudWatch actions. Do not put access keys in source or `.env`. |
| Process and application logs | CloudWatch Logs, metrics and alarms | Emit structured logs, retention limits and alarms for errors, CPU, disk and database health. Avoid passwords, session tokens and personal booking notes in logs. |
| Spend visibility | Billing Alarm and AWS Budgets | Create budget notifications before application resources. Billing metrics are in `us-east-1`. |

### Example least-privilege EC2 role policy

Replace the account, bucket and topic values with your own resource ARNs. This example allows reading one public asset bucket prefix, publishing one notification topic and writing logs to one log group. Add only actions the deployed application actually needs.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadApprovedPhotoAssets",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::YOUR_PRIVATE_ASSET_BUCKET/photos/*"
    },
    {
      "Sid": "PublishBookingEvents",
      "Effect": "Allow",
      "Action": ["sns:Publish"],
      "Resource": "arn:aws:sns:ap-south-1:YOUR_ACCOUNT_ID:captureMoments-booking-events"
    },
    {
      "Sid": "WriteApplicationLogs",
      "Effect": "Allow",
      "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
      "Resource": "arn:aws:logs:ap-south-1:YOUR_ACCOUNT_ID:log-group:/capturemoments/app:log-stream:*"
    }
  ]
}
```

If the app streams S3 assets directly, add the minimum `s3:GetObject` access it needs. Prefer CloudFront origin access for public media and keep customer records out of the asset bucket. An RDS connection uses network security groups and database credentials from a managed secret store; it should not require broad IAM database permissions for password auth.

## COST WARNING

AWS account offers and eligibility depend on the account plan and current terms. The current AWS Free Tier pages describe a credit-based offer for new customers, including about **US$100 signup credit** and the possibility of earning **up to about US$100 more** through activities. A Free plan is described as ending after six months or when credits run out, whichever comes first. These figures are not guaranteed for your account or every service. Verify current terms at [aws.amazon.com/free](https://aws.amazon.com/free/) and [AWS Free Tier terms](https://aws.amazon.com/free/terms/).

Before creating any resource, check your account type, remaining and expiry-dated credits, selected region, and AWS Organizations status. Credits may not cover every service or usage. RDS, NAT gateways, public IPv4 addresses, data transfer, storage and idle resources can still create costs depending on plan and configuration. Set a budget alert first and delete the demo resources when finished.

## AWS deployment playbook

Perform these steps in order. Read the current AWS console labels and pricing before creating anything.

1. **Secure the root account.** Use a unique password and MFA, store recovery details safely, and do not use root for routine work. Create a named IAM admin user or follow your course's approved identity setup, enable MFA and keep its access limited to administration.
2. **Create billing controls first.** In `us-east-1`, enable a CloudWatch billing alarm if available for the account. Create an AWS Budget with email alerts at 50%, 80% and 100% of your chosen small monthly limit. Billing metrics are published in `us-east-1` even when the app is in Mumbai. Confirm that alerts reach an address you monitor.
3. **Create S3 and CloudFront.** Create a private bucket in the intended region; block public access; enable encryption and versioning if appropriate. Upload only properly licensed images. Create CloudFront with S3 Origin Access Control, HTTPS, a restrictive cache policy and a simple content security policy. Test invalidation and access before adding real customer data.
4. **Create EC2.** Use a supported Linux image, a small instance appropriate to your account offer, a restricted security group, an instance profile and patched Node.js 18+. Deploy behind TLS for public access. Keep SSH limited to your IP or use a managed session method. Configure a process manager and CloudWatch logs.
5. **Create RDS MySQL.** Apply `schema.sql` as a starting point, use private subnets and a security group that allows connections only from the app. Set backups, retention and deletion protection appropriate for the demo. Use a managed secret rather than a source-code credential.
6. **Create SNS and Lambda.** Create a topic in `ap-south-1`; subscribe a Lambda with a least-privilege execution role. Test using sample payloads and do not send real customer details until privacy, consent and retention are decided.
7. **Finish CloudWatch.** Add log retention, dashboard metrics and alarms for application errors, instance health, disk, database connections and storage. Review alarm actions and test one notification.

### Teardown checklist

- Stop or terminate EC2 instances and remove unused volumes and snapshots.
- Delete the RDS instance after preserving anything you explicitly need; remove snapshots if they are not needed.
- Disable and delete the CloudFront distribution, then wait for deletion to finish.
- Empty and delete the S3 bucket, including object versions and delete markers.
- Release unused Elastic IP addresses and remove unused load balancers, NAT gateways, security resources and log groups.
- Remove SNS topics, Lambda functions and IAM roles/policies created only for the demo.
- Check Cost Explorer and the billing console for leftover billable resources and pending usage.

## Architecture

```text
Browser
  ├── CloudFront ── private S3 origin (HTML, CSS, JS and approved photos)
  └── HTTPS API ── EC2 Node service
                     ├── RDS MySQL
                     ├── SNS topic ── Lambda subscriber
                     └── CloudWatch Logs, metrics and alarms

Local capstone: browser ── localhost:3000 ── Node http ── data/database.json
```

### Local-to-AWS migration

1. Keep the current API contract and replace `db.js` calls with repository methods backed by RDS transactions. Add SQL migrations and verify date-overlap constraints under concurrent requests.
2. Move approved images to S3 and serve through CloudFront. Change portfolio URLs to CloudFront URLs and retain width, height, alt, caption and license metadata.
3. Move the Node service to EC2, run it as a non-root service user, terminate TLS at a managed front end and restrict inbound traffic.
4. Store production secrets in a managed secret store and grant access through the instance role. Rotate all development secrets.
5. Replace the notifier adapter with SNS publish after a database transaction commits. Make consumers idempotent and use retries/dead-letter handling.
6. Add CloudWatch dashboards, logs, alarms, backups and a tested restore procedure. Load-test before accepting real booking traffic.

### Shared responsibility for this capstone

AWS is responsible for the security **of** its cloud infrastructure, including the physical facilities and managed service foundations. The project owner is responsible for security **in** the cloud: IAM, account MFA, resource configuration, network rules, app code, input validation, data permissions, backups, logs, data retention and cleanup. With EC2, the owner also patches and hardens the guest operating system and Node runtime. AWS does not make an insecure application secure automatically.

## Seven-minute demo script

| Time | Demo |
|---|---|
| 0:00–0:35 | Introduce the occasion-first homepage and clarify that profiles, reviews and portfolio metadata are sample data. |
| 0:35–1:25 | Filter by occasion and city, search a name or language, and sort by price. Point out that card prices come from the Basic package. |
| 1:25–2:10 | Open a photographer profile, inspect packages, portfolio captions, reviews and availability. Use arrow keys in the lightbox. |
| 2:10–3:00 | Create an account and request a booking for tomorrow or later. Show that it starts in `WAITING_LIST` and amount due is ₹0. |
| 3:00–4:10 | Sign in as the admin account, assign a free photographer, and show the 48-hour simulated advance deadline. |
| 4:10–5:05 | Record advance received and show the booking timeline, invoice and admin notification log. Explain that no money moves. |
| 5:05–5:55 | Show cancellation confirmation, rescheduling rules, date blocking and review eligibility. |
| 5:55–6:35 | Explain local JSON persistence, write queue, scrypt, JWT revocation and server-side rules. |
| 6:35–7:00 | Map the local pieces to S3/CloudFront, EC2, RDS, SNS/Lambda and CloudWatch; finish with the cost and teardown checklist. |

## Viva Q&A

### AWS Cloud Practitioner concepts

1. **What is the AWS shared responsibility model?** AWS secures the cloud infrastructure; the customer secures their identities, data, configuration and workloads. The customer has more OS responsibility on EC2 than on a managed database.
2. **Why use IAM roles for EC2?** The application receives temporary credentials from an attached role instead of storing long-lived access keys in code.
3. **What does least privilege mean here?** Allow only the S3 object reads, SNS publish and log writes the app needs, scoped to named resources.
4. **Why keep the S3 bucket private?** CloudFront can retrieve approved objects through Origin Access Control while direct anonymous bucket access stays blocked.
5. **What does CloudFront do?** It caches content near users and can serve HTTPS from edge locations while using S3 as an origin.
6. **Why put RDS in private subnets?** The database should accept connections from the application network, not directly from the public internet.
7. **What is SNS used for?** SNS distributes event messages to subscribers; Lambda can process booking events asynchronously.
8. **What is CloudWatch used for?** Logs, metrics, dashboards and alarms help observe application and infrastructure health.
9. **Why create a budget before resources?** It provides early cost visibility and alerts. It does not guarantee that every charge is blocked.
10. **Why choose ap-south-1?** It is the Mumbai region, close to the target Indian audience; region choice affects latency, available services and price.

### This project's design

11. **Why use built-in `http`?** It keeps the capstone dependency-free and makes request parsing, routing and response behavior explainable.
12. **Why scrypt rather than bcrypt?** Node includes scrypt, so password hashing works without packages. A production EC2 build could adopt a maintained bcrypt implementation if the dependency policy allows it.
13. **How does password storage work?** Each user has a random salt and a derived hash; comparisons use constant-time byte comparison. `scrypt` is used because Node includes it. A production EC2 deployment can replace the password adapter with bcrypt after installing a maintained package, with a rehash or migration plan for existing scrypt hashes.
14. **How are sessions revoked?** The JWT has a unique `jti` and user token version. Logout stores the `jti` until expiry; a password change increments token version.
15. **Why does the booking begin on a waiting list?** The customer expresses a preference, while an admin checks availability and makes the final assignment.
16. **How is double booking prevented locally?** Booking writes are serialized in one process and every relevant date is checked before creation, rescheduling or assignment. A multi-instance deployment needs database transactions/constraints.
17. **Why is the advance zero while waiting?** No photographer is assigned yet. Assignment starts the 48-hour simulated advance deadline and makes the advance amount visible.
18. **Why keep a booking history array?** It gives customers and admins an auditable lifecycle timeline and explains system-driven release events.
19. **How is XSS reduced?** The frontend tagged template escapes interpolations by default; the server validates fields, and CSP blocks inline scripts.
20. **Why use an injectable clock?** Tests can move time across IST date boundaries and the advance deadline without waiting in real time.
21. **Why are review aggregates calculated?** Deriving rating and count from review records avoids mismatches between displayed summaries and stored reviews.
22. **Why does JSON storage have limits?** It is suitable for a local demonstration, but it lacks cross-process transactions, query indexes and horizontal scaling; RDS is the migration target.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Port 3000 is busy | Set `PORT=3001` in `.env`, restart, and open `http://localhost:3001`. |
| Wrong Node version | Run `node --version`; install a supported Node.js 18+ release. No package install is required. |
| Fonts do not load | Google Fonts may be unavailable offline or blocked by network policy. Georgia and system sans-serif fallbacks should remain. Check that the browser CSP allows the exact font domains. |
| 429 response | Wait for the `Retry-After` interval. Auth routes allow 10 requests per 15 minutes per IP; other API routes allow 120 per minute. Restarting the local server clears in-memory rate buckets. |
| JSON database is corrupted | Stop the server first. Preserve a copy of `data/database.json` for inspection, then restore a known-good backup. If no data must be kept, move the damaged file aside and restart to seed sample data. Never edit it while the server is writing. |
| Photos are missing | Run `node tools/check-photos.js`. The interface uses sample artwork while files are absent. Add only licensed images to the documented paths. |
| Session appears signed out | Check browser cookies and the system clock. The cookie is httpOnly, SameSite Strict and expires after two hours. Password changes revoke all earlier sessions. |
| `EADDRINUSE` on startup | Another server is listening on the configured port. Stop that process or choose a different `PORT`. |
| Admin panel is unavailable | Register the intended first user locally or set `ADMIN_EMAIL` before registering, then remove/reset the local JSON store only if its sample bookings can be discarded. |

## Known limitations

- Seeded profile and review records are illustrative sample data. No real photographer identity or portfolio has been reviewed.
- Missing photo files use procedural gradients with grain. The local sample artwork is not a photograph and is not evidence of a photographer's work.
- The JSON write queue only coordinates requests inside one Node process. It is not safe for multiple app instances or separate processes writing the same file.
- Booking notification records are simulated; the project sends no SMS, email or SNS message.
- Advance receipt is an admin-entered simulation. There is no Razorpay, card handling, refund workflow or financial ledger.
- Local password hashing and JWT logic are a teaching implementation and need professional security review before public use. Keep the server bound to localhost for the capstone.
- Browser-only visual behavior, device-specific screen readers, real photo licensing, font fallback metrics, motion smoothness, glass transparency and layout at every target width are **Not verifiable here** without running it in a browser and reviewing the result manually.

## Manual visual and functional QA

- [ ] Open at 320, 390, 768, 1024 and 1278 px widths; check clipped labels, search fields, buttons and sticky bars.
- [ ] Confirm card bottoms align and the booking CTA does not overlap form fields.
- [ ] Check hero artwork, ribbon, glass surfaces, typography fallback, image dimensions and missing-photo artwork on a real browser.
- [ ] Use reduced-motion and reduced-transparency operating-system settings and verify static/opaque fallbacks.
- [ ] Keyboard through navigation, filters, cards, dialogs, package selection, lightbox, booking forms and admin actions; confirm visible focus, Escape close and focus return.
- [ ] Test with a screen reader and confirm names, dialog labels, live toast messages, star ratings and status timelines are understandable without color.
- [ ] Confirm 44 px touch targets and 16 px form control text on a phone.
- [ ] Submit a date today, a valid future date, a busy date and an admin-blocked date; verify server errors and assignment behavior.
- [ ] Check Basic package price on card, profile, booking request and invoice; check waiting-list due is ₹0.
- [ ] Test cancellation without and with the explicit photographer-informed confirmation.
- [ ] Confirm sample-data labels remain visible in footer and admin panel.

## Run checks

```sh
node --test tests/core.test.js
node tools/sizes.js
node tools/check-photos.js
```

Tests use Node's built-in `node:test` runner. There is no `npm install` requirement. See the test output for exact pass/fail/skip totals. Then use the manual QA checklist for behavior that automated tests cannot establish.
