# CaptureMoments V4 — Research and Design Decisions

> **For:** Abhinavvv · Demo tomorrow (local, `localhost:3000`) · AWS deployment only after the college account arrives (Mon 21 Dec 2026)
> **Scope of this document:** R&D research and decisions only. It does not claim code was audited line-by-line, and it does not change code. Frontend / backend / QA should verify each checklist item against the actual V4 build before the demo.
> **Product in one line:** A modern, minimal photographer marketplace — 12 photographers, 9 Indian cities, 10 event types — where the customer joins a waiting list for **₹0**, and the **20% advance becomes due only after a photographer is assigned**. That honest, zero-pressure flow is the differentiator; every design decision below protects it.

---

## 0. Executive decisions (the short version)

| # | Decision adopted for V4 | Why (one line) |
|---|---|---|
| D1 | **Airbnb structure, Apple restraint, Pinterest imagery** — photo-first cards + sticky booking, but quiet chrome, one accent, generous whitespace; no true masonry for photographer cards | Marketplace trust + comparison need uniform cards; masonry breaks scanning/comparison and keyboard order |
| D2 | **Uniform card grid** (fixed aspect-ratio image, same fields in same order on every card), not variable-height masonry, not dense admin table | Users compare price/rating/city across cards; uniformity is what makes comparison possible |
| D3 | **Sticky booking panel on desktop, sticky bottom bar on mobile** on the profile page; one primary CTA per screen | The booking action + price must never scroll away; competing CTAs create hesitation |
| D4 | **Calendar shows unavailable dates as disabled *before* selection**, with a legend and text label — never colour alone; server still rejects overlaps (409) | Preventing an invalid choice beats erroring after it; UI prevention + server enforcement = defence in depth |
| D5 | **Compare = max 3 photographers**, grouped rows, sticky column headers (photo/name/price), “only differences” toggle, row separators | Baymard testing: these four details decide whether compare is usable or abandoned |
| D6 | **Trust = verified reviews only** (confirmed/completed booking, one per booking), rating **always with count**, distribution breakdown, response time, transparent ₹0 → 20% → 80% money timeline; no fake urgency, no homepage discount badges | A rating without a count is meaningless; manufactured urgency (“Rare find!”) contradicts the zero-pressure promise |
| D7 | **WCAG 2.2 AA as the floor**: 4.5:1 body text, 3:1 large text/UI/focus, visible `:focus-visible`, ≥44px touch targets, `prefers-reduced-motion` respected, status never by colour alone | Accessibility is also demo quality: keyboard-only and 320px-wide must still complete a booking |
| D8 | **Performance budget**: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 (75th percentile targets); hero image eager + `fetchpriority="high"`, everything below the fold lazy, every image has dimensions/`aspect-ratio` | Vanilla JS is already light — images are the risk, not the framework (there is none) |
| D9 | **AWS: guardrails before resources.** Budgets (zero-spend + monthly forecast) + Free Tier alerts + CloudWatch billing alarm in `us-east-1` are created *before* EC2/RDS | Budgets alert, they do not stop resources; billing data is delayed — early warning is the only protection |
| D10 | **Verify the college account type first.** Accounts created on/after 15 Jul 2025 are credit-based (Free/Paid plan), **not** legacy 12-month 750-hour free tier | Most online guides still describe the old model; assuming “750 free hours” on a new account is how surprise bills / account closure happen |
| D11 | **S3 private + CloudFront with Origin Access Control (OAC)** for frontend/photos; never a public bucket / website endpoint | OAC is AWS-recommended; website endpoint forces public + HTTP-only origin |
| D12 | **EC2 (API) + RDS MySQL private** (public access **No**, security group allows 3306 only from the EC2 app security group), **SNS + Lambda** for notifications, **IAM roles not access keys**, **CloudWatch** logs/alarms, secrets in Secrets Manager / env — never in git | This is the exact service mapping the viva expects, with least-privilege at each seam |
| D13 | **No NAT Gateway, no ALB, no Multi-AZ, no Elastic IP left idle** in the student deployment unless the trainer explicitly requires it | These are the classic silent hourly charges that burn credits while “nothing is running” |
| D14 | **Cleanup is a feature**: tag everything `Project=CaptureMoments`, keep a written teardown list, delete (not just stop) RDS/EC2 when the project ends; RDS auto-restarts after 7 days stopped | “Stopped” ≠ “free” for RDS/EBS/snapshots/IPs |

---

## 1. Modern minimal marketplace design

### 1.1 What the references actually do

**Airbnb — trust + booking marketplace.** The flow is home → search → photo-card results → listing detail (gallery → price/CTA → details → reviews) → short booking flow. Critical patterns: one primary action per page; layered trust (photos → host identity/badge → rating + review count → response rate/time → detailed reviews → transparent price breakdown); sticky CTA (desktop sidebar card, mobile fixed bottom bar with price); progressive disclosure (photos first for emotion, details for rational evaluation, reviews for proof, then commitment) [1]. Visually: bright white canvas, warm near-black text, large photography, one coral accent used sparingly, soft radii, sticky header/booking card where conversion matters [2].

**Apple — restraint.** Clarity (legible, every element has a purpose), deference (UI recedes, content leads, minimise clutter), depth/consistency; 8-point spacing grid, ~17pt body, minimum 44×44pt interactive targets [3]. Note: [3] is a secondary summary of Apple’s Human Interface Guidelines, used here for principles, not quoted as Apple’s own text.

**Pinterest — visual discovery.** Image-first, borderless cards, masonry variable-height grid with tight gutters, minimal metadata below the image, hover actions, infinite scroll [4]. The hard parts of masonry are real: reading/tab order breaks in CSS-columns mode, scroll jumps if image sizes are unknown, DOM grows unbounded [5].

### 1.2 Approaches compared

| Approach | Strength | Weakness for CaptureMoments | Verdict |
|---|---|---|---|
| **A. Pinterest masonry** for photographer listing | Feels premium/editorial; portfolio photos shine | Cards have different heights → price/rating rows never align → comparison by eye fails; tab/screen-reader order can diverge from visual order; CLS risk if aspect ratios unknown [5] | **Reject for listing; adopt for portfolio gallery inside a profile** (where browsing, not comparing, is the task) |
| **B. Airbnb uniform photo cards** | Scannable, comparable, trust fields in fixed positions, sticky booking is proven | Can look generic if chrome is copied literally | **Adopt structure**, differentiate with Indian cities/events, ₹ pricing, waiting-list flow, own palette/type |
| **C. Dense table / admin-style list** | Maximum data per screen | Intimidating for customers, kills photography (the product), poor on mobile | **Reject for customers; keep for Admin dashboard only** |
| **D. Apple-style minimal single-column story** | Calm, premium, focused | Too slow to browse 12 photographers across 9 cities; hides choice | **Adopt restraint** (whitespace, one accent, type hierarchy), **reject single-column for discovery** |
| **E. Discount/urgency-led commerce** (badges, countdowns, “20% off” hero) | Short-term clicks | Directly contradicts “₹0 waiting list, pay only after assignment”; user already rejected homepage discount promotion as cheap-looking | **Reject.** Advance is explained in booking, not advertised as an offer |

### 1.3 Decisions adopted — discovery & cards

- **Card anatomy, identical on every card, in this order:** photo (fixed aspect ratio, e.g. 4:3) → name + city → specialties/event tags (max 2–3, then “+n”) → ★ rating **with review count** → starting price in ₹ with unit (“from ₹X / event”) → favourite + compare controls with **word labels**, not icon-only mystery buttons. Same fields, same order, same units — that is what makes 12 cards comparable at a glance.
- **Card density:** comfortable, not dense. Generous gutters, 16–20px radius, flat or one soft shadow — not both border + heavy shadow + gradient. Photography is the colour; chrome stays neutral with **one accent** reserved for the primary CTA / active state [2][4].
- **Search/filter bar is the hero utility:** city, event type, budget, search text, sort (rating / price / reviews). Filters must show active state + result count + one-tap clear; empty results need a recovery path (“No photographers in X for Y — try nearby city / clear budget”), never a dead end.
- **No infinite scroll for 12 items.** Show all/filtered results; infinite scroll [4] solves a scale problem V4 does not have and hurts footer access, keyboard navigation, and “how many are there?” clarity.
- **Favourites** are a save-for-later signal (Pinterest “Save” idea [4][5]) — but the button must work by tap/keyboard, not hover-only. Hover-only actions fail touch and keyboard users.

### 1.4 Decisions adopted — profile & sticky booking

- **Progressive disclosure order on profile:** gallery → identity/trust summary (rating+count, response time, languages, equipment) → packages (Basic/Standard/Premium, same rows in same order) → availability calendar → verified reviews with distribution → booking. Emotion → evidence → commitment [1].
- **Sticky booking panel (desktop right rail; mobile bottom bar)** always shows: selected package price, date(s) if chosen, **“₹0 to join waiting list”**, and the single primary CTA. Secondary actions (favourite, compare, share) stay visually secondary.
- **Money timeline, stated before commitment, in plain words:** `Today: ₹0 (waiting list) → Photographer assigned: 20% advance due → Before event: 80% balance`. Transparent breakdown before booking is a core Airbnb trust pattern [1]; here it is also the product promise, so it appears on the profile, in booking, and on the confirmation — identically worded.
- **No fake urgency.** Do not copy “Rare find / usually booked” pressure banners. If a date is genuinely unavailable, the calendar says so factually (see 1.5). Calm honesty is the brand.

### 1.5 Decisions adopted — calendar UX

Research is blunt: if a calendar does not communicate availability clearly, users check dates one by one, get frustrated, and abandon; sold-out dates should be visibly disabled in the calendar itself, not revealed after a search; illogical options (past dates, end before start) should be removed, not errored [6].

- **Unavailable = disabled + labelled**, before tap: greyed **plus** strikethrough/dot **plus** accessible name (“14 Dec, unavailable”) — never colour alone (also WCAG 1.4.1, §2).
- **Legend** next to the calendar: Available / Booked / Selected / Today. One line, always visible.
- **Rules at the moment they apply** [6]: same-day booking blocked → say “Bookings start from tomorrow” under the calendar, and make today unselectable. Multi-day range → show “N days” count as the range is chosen.
- **Range logic:** end date cannot be before start; if the range crosses a booked date, say which date blocks it and offer the nearest workable alternative — not a generic “no availability” [6].
- **Mobile:** month grid with ≥44px day targets (WCAG minimum is 24px [6][7], but calendar mis-taps are costly — adopt Apple’s 44pt [3]); nothing (sticky bar, banner, chat button) may cover the calendar or the focused day [6][7].
- **Typed/native date input as an alternative path** in the booking form, with format hint and validation messages that name the fix. Calendar is for choosing; typing is for people who already know their date. Both must enforce the same rules, and the **server remains the final authority** (overlap → 409) because UI state can be stale.

### 1.6 Decisions adopted — compare

Baymard’s testing found comparison critical for spec-heavy choices, yet users struggle and abandon when it is poorly designed. Four details help: **(1) hide/remove identical attributes (“only show differences”), (2) group attributes by category, (3) persist/sticky column headings (name, thumbnail, price) while scrolling, (4) horizontal row styling (lines or alternating shading) to guide the eye** [8].

- **Limit: 3 photographers** (2–3 on mobile). More columns = unreadable; the limit itself must be explained when reached (“Compare up to 3 — remove one to add another”).
- **Selection from the card** with a labelled “Compare” control + persistent tray showing who is selected and a “Compare now” action; selection state survives filtering/sorting.
- **Grouped rows, decision-first:** Price & packages → Rating/reviews/response → City/languages/specialties → Equipment → Availability. Same units everywhere (₹, hours, counts).
- **Sticky headers** with photo, name, starting price, and Book/View action per column; **“Only differences” toggle**; row separators; remove-from-compare in each column [8].
- Compare must be fully keyboard-operable and readable at 320px (horizontal scroll of the table region is acceptable; page-level two-direction scroll is not — §2).

### 1.7 Decisions adopted — trust signals

- **Verified reviews only:** review allowed only after a confirmed/completed booking with that photographer, one review per booking. Verification tied to the transaction is the single strongest review-trust signal [9][10]. Label each review “Verified booking” with event type + date.
- **Rating + count, always together** (“4.8 · 23 reviews”), plus **distribution histogram** on the profile. An average alone hides whether 3.0 means “everyone said 3” or “half 5, half 1” [9]; volume matters as much as score [9][10].
- **Small-sample honesty:** with few reviews, do not over-claim. Show the count prominently; sorting by rating should not let 5.0-from-1-review silently outrank 4.8-from-40 without the count being visible. (Bayesian adjustment [9][10] is a post-demo enhancement — note it in viva as future work, do not fake it.)
- **Operational trust:** response time, languages, equipment list, packages with explicit inclusions/exclusions, cancellation rule stated before booking (“Cancel only after confirming the photographer is informed — dates are then released”).
- **Reviews appear after booking, not as homepage decoration**, and seed/demo reviews must be presented honestly as sample data in the viva. No invented “10,000 happy customers” counters.

---

## 2. Accessibility + performance (vanilla JS)

### 2.1 Accessibility — WCAG 2.2 AA floor

WCAG 2.2 is the current W3C Recommendation [11]; AA is the widely used target [7]. The checks that most often break in a restyle:

| Area | Standard | V4 decision |
|---|---|---|
| Text contrast | 4.5:1 normal text; 3:1 large text (≥24px, or ≥18.5px bold) — 1.4.3 [7][11] | Check **every** text/background pair in **light and dark mode**, including muted/secondary text, placeholders, disabled states, text over photos (add scrim or move text off image) |
| Non-text contrast | 3:1 for UI boundaries, icons, focus indicators — 1.4.11 [7] | Input borders, chip outlines, star icons, calendar day states must pass against adjacent colours |
| Focus visible | 2.4.7; never `outline:none` without replacement [7] | `:focus-visible { outline: 3px solid …; outline-offset: 2px }` everywhere; focus ring ≥3:1 |
| Focus not obscured | 2.4.11 (new in 2.2): sticky headers/bars must not fully cover focused element [7][11] | `scroll-padding-top` = sticky header height; test tabbing through cards/calendar with sticky booking bar present |
| Target size | 2.5.8: ≥24×24px AA [7][11] | Adopt **44×44px** for touch (Apple [3]): calendar days, favourite/compare, chips, close buttons |
| Colour alone | 1.4.1: colour never the only signal [7] | Booking status = icon + words; calendar unavailable = style + label; form errors = text, not just red border |
| Motion | `prefers-reduced-motion`; auto-moving >5s needs pause/stop/hide (2.2.2) [7] | Reduced-motion: no parallax/large slides/auto-carousel; crossfade or instant. Buttery animation is the goal **only** for users who have not opted out |
| Reflow / zoom | Works at 320 CSS px, 200% zoom without loss (1.4.10/1.4.4) [7] | Test 320px + 200% zoom: booking completable, no clipped CTA, no page-level horizontal scroll |
| Semantics | Native elements first [7] | `<button>` for actions, `<a>` for navigation, `<label>` on every input (never placeholder-as-label), landmarks, skip link, logical heading order, alt text that describes the portfolio photo (or `alt=""` if purely decorative) |
| Forms & errors | Visible labels, instructions, error identification/suggestion (3.3.x) [7] | Errors name the field + fix, are announced (live region / focus to summary), and never clear the user’s entered data |
| Status messages | Programmatically determinable (4.1.3) [11] | “Added to compare”, “Booking request sent — waiting list”, filter result counts announced via `aria-live` polite region |

**Dark mode** is a second theme to pass, not an afterthought: re-check contrast, focus ring, calendar states, and image scrims in dark. Respect `prefers-color-scheme` on first visit; remember manual toggle.

### 2.2 Performance — Core Web Vitals + vanilla JS

Targets (75th percentile of real visits): **LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1** [12][13]. For a local demo these are lab targets (Lighthouse / DevTools throttling), but designing to them is what makes the AWS/CloudFront story credible later.

- **LCP is usually the hero image.** Make it discoverable in HTML (`<img>`, not CSS background / JS-injected), eager-load it with `fetchpriority="high"`, right-size it (responsive `srcset`, modern format where possible). **Never lazy-load the LCP image** [12][13].
- **Lazy-load below the fold:** photographer card/portfolio images `loading="lazy"` + `decoding="async"`. With 12 photographers × portfolio images, eager-loading everything is the easiest way to fail LCP on mobile data.
- **CLS = reserve the box:** every image has `width`/`height` or CSS `aspect-ratio`; skeleton/placeholder occupies the same box; fonts do not swap-shift headings; sticky bars do not inject and push content [12][13].
- **INP = keep the main thread free:** any task >50ms is a long task that delays input [14][15]. Vanilla JS helps (no hydration), but filtering/sorting/rendering, calendar rendering, and compare rendering must stay small: render only what changed, batch DOM writes (fragment / single `innerHTML` build for a list, then attach), debounce search input, passive scroll/touch listeners, no layout thrashing (batch reads, then writes) [14][15].
- **Script loading:** `defer` for app scripts (parallel download, ordered execution after parsing); never a blocking script in `<head>` [14][15]. No third-party scripts in V4 — keep it that way; each one is INP/CLS risk with no demo benefit.
- **Fonts:** system stack or one self-hosted/hosted family with `font-display: swap` and limited weights. A “Pinterest-level font” that blocks first paint or shifts layout fails the premium test it was meant to pass.
- **Measure honestly:** Lighthouse mobile (throttled) + DevTools Performance recording of filter/compare/calendar interactions. Lab ≠ field [12] — say so in viva; do not claim field CWV without real-user data.

### 2.3 Approaches compared (frontend tech)

| Approach | Verdict for V4 |
|---|---|
| Vanilla JS + static HTML/CSS (current) | **Adopt.** Zero install, trivial EC2/S3 deploy, best INP starting point, explainable in viva by a beginner. Cost: discipline needed for state/rendering — acceptable at 12-photographer scale |
| React/Next.js rewrite before demo | **Reject.** Build tooling, hydration cost, and re-learning risk the night before a demo; no user-visible gain at this scale |
| Heavy animation library | **Reject.** CSS transitions/transforms + reduced-motion guard achieve “smooth”; library weight hurts INP/LCP |
| CSS-columns masonry everywhere | **Reject** (§1.2): order/CLS/comparison problems [5] |
| Server-rendered everything | **Defer.** Static frontend + API is the AWS mapping (S3+CloudFront / EC2); SSR is future work, not a demo-night change |

---

## 3. AWS Cloud Practitioner deployment + free-tier cost safety

### 3.1 First, the account-type trap (read before creating anything)

AWS changed Free Tier for **new accounts on 15 July 2025**: new customers get **$100 credit at sign-up + up to $100 more** for activities, and choose a **Free plan** (expires 6 months after sign-up or when credits are depleted, whichever first; no charges until upgrade to Paid) or a Paid plan [16]. Accounts created **before** that date remain on **legacy** Free Tier (12-month offers etc.) [17]. Always-free offers still exist for some services — e.g. Lambda 1M requests + 400,000 GB-seconds/month [18], SNS 1M publishes / 1,000 email deliveries per month [19], CloudFront 1 TB data transfer out + 10M requests/month [20] — but EC2/RDS/S3 allowances depend on plan/credits/eligibility, **not** a guaranteed “750 free hours” on a brand-new college account.

**Decision:** On Mon 21 Dec, before launching anything, record: (a) Free vs Paid plan, (b) credit balance + expiry dates from the Billing console (source of truth for that account), (c) whether the account is in an AWS Organization / college-managed (which may change eligibility and who can set budgets), (d) trainer-required region + services. If the trainer’s instructions assume legacy free tier, flag the mismatch politely with the console evidence — do not silently follow a guide that bills credits.

**Viva framing (Cloud Practitioner CLF-C02):** domains are Cloud Concepts 24%, Security & Compliance 30%, Cloud Technology & Services 34%, Billing/Pricing/Support 12%; the exam validates shared responsibility, security best practices, costs/billing, and core compute/network/database/storage services [21]. CaptureMoments maps cleanly: shared responsibility (AWS secures *of* the cloud; we configure IAM/security groups/encryption *in* the cloud), Well-Architected pillars (operational excellence, security, reliability, performance efficiency, cost optimization, sustainability) [21], and pricing/billing tools (Budgets, Cost Explorer, Pricing Calculator). Say what is **designed** vs **deployed** honestly until it is actually live.

### 3.2 Guardrails before resources (order matters)

Budgets **alert, they do not stop resources by default**, and billing data updates only a few times a day — alerts are a safety net, not real-time protection [22]. Therefore:

1. **Root lockdown:** MFA on root, **no root access keys**, daily work via IAM Identity Center / IAM user, enable IAM access to Billing information if needed [22][23].
2. **Free Tier usage alerts ON** in Billing preferences + correct email [22][24]; also enable **CloudWatch billing alerts** there (required before a billing alarm works) [24].
3. **Zero-spend budget** (template: notifies after spending exceeds Free Tier limits [25]) **plus a small monthly cost budget** with actual alerts at 50%/80% and **forecasted** alert at 100% — forecast warns *before* crossing [22][25].
4. **CloudWatch billing alarm** on `EstimatedCharges` — billing metrics exist **only in `us-east-1`** regardless of where resources run; confirm the SNS email subscription or it fires silently [22].
5. **Tag everything** `Project=CaptureMoments` (+ owner/env) and activate cost-allocation tags early (they take time to appear in Cost Explorer) [22].
6. **Cost Explorer check** after first deploy, then weekly while resources live; enable Cost Anomaly Detection if available on the account [22].
7. **Never** paste root password, access keys, RDS password, or token secrets into chat/git/screenshots. Rotate immediately if exposed.

### 3.3 Service-by-service decisions

| Layer | Decision | Why / guardrail |
|---|---|---|
| **Frontend + photos: S3 + CloudFront** | Private S3 bucket (Block Public Access ON), CloudFront distribution with **Origin Access Control (OAC)**, sign requests, bucket policy allows only that distribution [26]. Default CloudFront HTTPS domain for the project; custom domain/ACM only if trainer requires | OAC is AWS-recommended over legacy OAI; S3 website endpoint cannot use OAC and forces public/HTTP origin [26]. CloudFront always-free allowance is generous for a demo [20]; cache static assets, invalidate sparingly (invalidations beyond free paths cost) |
| **Backend API: EC2** | One small instance (free-plan-eligible size confirmed in console, e.g. t3.micro-class [18] — verify, do not assume), Node app behind Nginx/PM2 or equivalent, security group: 80/443 from internet (or CloudFront only if architected), SSH 22 **only from own IP** or use Session Manager; IAM **instance role**, no access keys on the box | EC2 = full runtime control, matches zero-dependency Node; instance role gives temporary credentials [23]. **No NAT Gateway, no ALB** for student scale — both are hourly-charge traps [22][27] |
| **Database: RDS MySQL** | **Public access: No**, private subnets (DB subnet group ≥2 AZs), security group allows **3306 only from EC2 app security group** (never `0.0.0.0/0`), encryption at rest ON at creation, automated backups on (e.g. 7 days), deletion protection ON while project is live, master password managed in Secrets Manager [28][29] | “Never open your database port to the internet” [28]. Multi-AZ/read replicas/RDS Proxy are production answers — **defer** them: they cost money and are not needed to prove the concept; name them as scale-up path in viva |
| **Notifications: SNS + Lambda** | EC2 publishes “booking assigned/confirmed/cancelled” event → SNS topic → Lambda formats + sends email (or SNS email subscription for simplest demo). Include unique event/booking ID; make handler **idempotent** (same event twice ≠ two emails); configure DLQ/failure destination + CloudWatch alarm on errors [30] | At-least-once delivery + retries mean duplicates *will* happen eventually [30]. SNS/Lambda always-free allowances cover demo volume many times over [18][19]. Confirm every email subscription |
| **IAM least privilege** | Roles for EC2/Lambda scoped to exact actions/resources (publish to **one** SNS topic, read **one** secret, write logs to **one** log group); policies on groups/roles, not users; start minimum, add only on proven need [23] | Full admin for the app role is the classic student leak; least privilege is a named CLF-C02 security expectation [21][23] |
| **Secrets** | Secrets Manager (RDS master + app token secret) or EC2 env file outside git; `.env`/`data/` never committed | A secret in git history is compromised even after deletion — rotate |
| **CloudWatch** | Structured JSON app logs → CloudWatch Logs with **retention set** (e.g. 7–14 days, not “never expire”); alarms: billing (us-east-1), EC2 CPU/status, Lambda errors, RDS CPU/storage | Logs ingestion/storage “grow quietly” [22]; retention is a cost control, not housekeeping |
| **Region** | One region for EC2/RDS/S3/Lambda/SNS close to users (trainer’s choice; Mumbai `ap-south-1` is the natural India default if free to choose), billing alarm still in `us-east-1` [22] | Splitting services across regions adds latency, data-transfer cost, and cleanup misses |
| **Backups / data** | RDS automated backups + final snapshot decision at teardown; local `db.json` backed up before migration; seed data reproducible | A demo that cannot be re-seeded cannot be recovered live |

### 3.4 Approaches compared (AWS architecture)

| Approach | Strength | Weakness / cost risk | Verdict |
|---|---|---|---|
| **A. S3+CloudFront / EC2 / RDS / SNS+Lambda** (trainer mapping) | Matches curriculum + viva service-by-service; each tier independently explainable | EC2+RDS run (and bill credits) 24/7 even with zero users | **Adopt**, with guardrails + teardown discipline |
| **B. Fully serverless** (S3+CloudFront / API Gateway+Lambda / DynamoDB) | Scales to zero, always-free friendly [18][19] | Rewrites backend + data model; DynamoDB ≠ trainer’s RDS/MySQL expectation; harder for beginner to debug live | **Reject for this project**; mention as alternative in viva |
| **C. Single EC2 for everything** (frontend+API+MySQL on one box) | Cheapest/simplest to launch | Fails the learning objective (no S3/CloudFront/RDS/SNS to demonstrate); single point of failure; DB patching/backup on student | **Reject** except as emergency fallback if RDS is blocked by account limits |
| **D. “Production-grade”** (ALB + Auto Scaling + Multi-AZ RDS + NAT + WAF) | Real-world HA pattern | Hourly charges for ALB/NAT/Multi-AZ burn credits fast [22][27]; complexity hides the concepts being assessed | **Reject for deployment; describe as scale-up path** |
| **E. Public S3 website hosting only** | Fastest static demo | Public bucket, HTTP origin, no API/DB/notifications — not the project | **Reject** (see OAC decision [26]) |

### 3.5 Cleanup / teardown (write it before you deploy)

Surprise charges come from forgotten running EC2, EBS volumes/snapshots after termination, idle public IPv4/Elastic IPs, NAT Gateways, RDS class/hours, and CloudWatch Logs [22]; a NAT Gateway alone is roughly $32/month even with zero traffic [27]. RDS stopped instances **restart automatically after 7 days** — delete, don’t stop, when finished [29].

Teardown order (verify each in console, in the correct region):
- [ ] Export/backup anything needed (DB snapshot decision made explicitly — final snapshot costs storage [28][29])
- [ ] Delete RDS instance (disable deletion protection first) + manual snapshots no longer needed
- [ ] Terminate EC2 + delete orphan EBS volumes/snapshots + release Elastic IP
- [ ] Delete Lambda, SNS topics/subscriptions, CloudWatch log groups/alarms (keep billing alarm/budgets)
- [ ] Empty + delete S3 bucket; disable/delete CloudFront distribution (wait for deployment to finish)
- [ ] Delete IAM roles/policies created for the project; remove access keys if any were created
- [ ] Check **all regions** for running instances; check Cost Explorer next day for residual charges
- [ ] Keep budgets/alerts active after teardown — they are the proof nothing is still billing

---

## 4. Concrete checklists

### 4.1 Frontend — verify before demo

- [ ] One primary CTA per screen; sticky booking panel (desktop) / bottom bar (mobile) shows price + “₹0 waiting list” + CTA at all scroll positions, without covering content/focus
- [ ] Cards uniform: fixed image aspect ratio, identical field order, rating **with count**, ₹ price with unit, labelled Favourite/Compare (not hover-only, not icon-only)
- [ ] Filters (city/event/budget/search/sort): active state visible, result count announced, clear-all works, empty state offers recovery
- [ ] Profile order: gallery → trust summary → packages → calendar → verified reviews + distribution → booking; money timeline ₹0 → 20% → 80% worded identically everywhere
- [ ] Calendar: unavailable disabled + labelled + legend; today/past unselectable with “from tomorrow” note; range day-count shown; range crossing booked date names the blocking date; day targets ≥44px
- [ ] Compare: max 3 with explained limit, persistent tray, grouped rows, sticky photo/name/price headers, “only differences” toggle, row separators, remove per column, usable at 320px
- [ ] Contrast 4.5:1 body / 3:1 large+UI+focus in **light and dark**; `:focus-visible` ring everywhere; `scroll-padding-top` for sticky header; status/calendar/errors never colour-alone
- [ ] Keyboard-only: full journey (filter → profile → calendar → booking → compare) with visible focus, logical order, Esc closes dialogs/menus and returns focus, skip link works
- [ ] `prefers-reduced-motion`: no parallax/large motion/auto-carousel; animations still communicate state without motion
- [ ] 320px width + 200% zoom: booking completable, no clipped CTA, no page-level horizontal scroll
- [ ] Images: hero eager + `fetchpriority="high"` + responsive size; below-fold `loading="lazy"`; **every** image has dimensions/`aspect-ratio` + meaningful alt or `alt=""`
- [ ] Scripts `defer`, no blocking head script, no third-party scripts; search input debounced; filter/compare/calendar interactions feel instant (no >50ms jank) [14][15]
- [ ] Lighthouse mobile run recorded (LCP/CLS/TBT) — lab result labelled as lab, not field CWV [12]

### 4.2 Backend — verify before demo

- [ ] Booking rules enforced server-side regardless of UI: tomorrow-onwards, overlap (incl. multi-day) → 409, cancel requires photographer-informed → else 400, review only after confirmed/completed + one per booking
- [ ] Money state correct: waiting list `advanceDueNow: 0`; advance due only after admin assignment; amounts shown as due (no fake payment success)
- [ ] Auth: hashed passwords (scrypt/salt), signed expiring tokens, rate limiting, first-user-admin protected, admin routes 403 for customers, honest error shape/status codes (400/401/403/404/409/429)
- [ ] Input validation on every endpoint (dates, IDs, package, budget, review rating/text); booking lookup by ID does not leak other users’ data
- [ ] Structured JSON request logs (CloudWatch-ready), health endpoint, atomic DB writes, seed/reset path tested, `data/` + secrets git-ignored and absent from repo history
- [ ] Notification log records assignment/cancellation events with booking ID (SNS-ready payload: unique event ID, type, recipient, timestamp) for idempotent Lambda handling later [30]
- [ ] API tests pass (`npm test`) on a clean checkout/reset DB; demo data (12/9/10) counts match UI claims

### 4.3 QA — demo-day verification

- [ ] Golden path rehearsed end-to-end on the demo laptop: browse → filter → profile → calendar → join waiting list (₹0) → admin assigns → advance due shown → cancel-with-informed → review after completion
- [ ] Negative paths: double-booking same dates, same-day booking, cancel without informed, review without booking, duplicate review, wrong password, rate-limit — each shows a clear, honest message
- [ ] Mobile viewport + keyboard-only + dark mode + reduced-motion passes completed (not just desktop mouse)
- [ ] Offline/slow-image behaviour: layout does not jump (CLS), alt/placeholder keeps cards readable, booking still completable
- [ ] Fallbacks ready: alternate port if 3000 busy, DB reset/reseed steps, admin credentials known (not written in chat/screenshots), charger + local copy of project
- [ ] Viva honesty lines ready: local tonight vs AWS Monday; sample data; payments as amounts due; what each AWS service will do and why; free-tier account type to be verified, guardrails first
- [ ] No secret visible in any screenshot, tab, terminal, or repo view during demo

### 4.4 AWS — verify on/after Mon 21 Dec (do not start before account + trainer go-ahead)

- [ ] Account type recorded: Free vs Paid plan, credits + expiry, Organization/college management, required region/services [16][17]
- [ ] Root MFA, no root keys, non-root daily user, billing access configured [22][23]
- [ ] Free Tier alerts + CloudWatch billing alerts enabled with monitored email [24]
- [ ] Zero-spend budget + monthly budget (50%/80% actual, 100% forecasted) created [22][25]
- [ ] CloudWatch billing alarm in `us-east-1` + SNS subscription **confirmed** [22]
- [ ] Tags `Project=CaptureMoments` on every resource; cost-allocation tags activated [22]
- [ ] S3 private + CloudFront OAC; direct S3 URL does **not** serve content; CloudFront HTTPS URL does [26]
- [ ] EC2: smallest eligible size, SSH restricted/Session Manager, instance role (no keys), app restarts on reboot, health check passes
- [ ] RDS: public access **No**, 3306 only from EC2 security group, encryption on, backups on, deletion protection on, secret in Secrets Manager [28][29]
- [ ] SNS+Lambda: assignment event sends exactly one email (retry/idempotency tested), DLQ + error alarm configured, subscriptions confirmed [30]
- [ ] IAM policies scoped to single topic/secret/log group; no `*:*`, no policies directly on users [23]
- [ ] CloudWatch log retention set; CPU/error/billing alarms tested (test notification received)
- [ ] **No** NAT Gateway / ALB / Multi-AZ / idle Elastic IP unless trainer explicitly required and budget-approved [22][27]
- [ ] Cost Explorer checked 24h after deploy; teardown list (§3.5) written with resource IDs/names and owner
- [ ] Public URL tested from phone on mobile data; demo still works locally if AWS is down

---

## 5. Sources

All URLs copied verbatim from search results gathered for this document. Secondary summaries are labelled as such; AWS/W3C/Baymard primary sources are preferred where available.

1. Airbnb competitor UX research (secondary analysis) — https://github.com/robertjanmastenbroek/selah.fm/blob/HEAD/archive/UX_COMPETITOR_RESEARCH.md
2. Airbnb design-system analysis (secondary) — https://github.com/scofieldfree/website-to-design/blob/HEAD/design-md/airbnb/DESIGN.md
3. Apple HIG principles summary (secondary, not Apple’s own text) — https://github.com/mekedron/clipslop/blob/HEAD/.agents/skills/liquid-glass/references/apple-hig.md
4. Pinterest design research (secondary) — https://github.com/julearning/website/blob/HEAD/docs/spec/DESIGN-RESEARCH.md
5. Pinterest masonry engineering trade-offs — https://allahabadi.dev/frontend-system-design/questions/design-pinterest-masonry/
6. Hotel booking calendar design (citing Baymard + NN/g) — https://www.plading.com/blog/hotel-booking-calendar-date-picker
7. WCAG 2.2 AA designer checklist — https://byaao.com/news/wcag-checklist-for-designers
8. Baymard Institute, comparison feature scanning — https://baymard.com/research-articles/user-friendly-comparison-tools
9. Building a review system users trust — https://veldsystems.com/blog/building-review-rating-system-users-trust
10. Designing ratings/reviews for marketplaces — https://www.yeshbe.com/blog/designing-ratings-reviews-and-reputation-systems
11. W3C, Web Content Accessibility Guidelines (WCAG) 2.2 — https://www.w3.org/TR/wcag/
12. Core Web Vitals thresholds/fixes — https://rgdev.studio/resources/blog/core-web-vitals-2026/
13. Core Web Vitals guide — https://pxbo.com/en/guides/web-vitals-guide/
14. JavaScript performance techniques — https://xcodx.io/blog/performance/how-to-speed-up-javascript
15. JavaScript performance strategies — https://loadfocus.com/blog/2025/10/mastering-javascript-for-performance
16. AWS announcement, Free Tier credits + 6-month free plan (15 Jul 2025 change) — https://aws.amazon.com/about-aws/whats-new/2025/07/aws-free-tier-credits-month-free-plan
17. AWS Legacy Free Tier — https://aws.amazon.com/free/legacy
18. AWS Free Compute (EC2 eligible sizes, Lambda always-free) — https://aws.amazon.com/free/compute/
19. AWS Free Serverless (Lambda/SNS always-free limits) — https://aws.amazon.com/free/serverless
20. AWS Free Networking & Content Delivery (CloudFront always-free) — https://aws.amazon.com/free/networking/
21. AWS Certified Cloud Practitioner (CLF-C02) Exam Guide — https://d1.awsstatic.com/training-and-certification/docs-cloud-practitioner/AWS-Certified-Cloud-Practitioner_Exam-Guide_C02.pdf
22. Cost guardrails: Budgets, billing alarms, Free Tier alerts (AWS Builder Center) — https://builder.aws.com/content/3N79e3SRJBGB8dXFr1pFAIUPvSL/cost-guardrails-for-your-aws-learning-account-budgets-billing-alarms-and-free-tier-alerts
23. AWS Security Hub IAM controls / least privilege (AWS docs) — https://docs.aws.amazon.com/securityhub/latest/userguide/iam-controls.html
24. Customizing Billing preferences (AWS docs) — https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/billing-pref.html
25. Using a budget template — zero-spend / monthly (AWS docs) — https://docs.aws.amazon.com/cost-management/latest/userguide/budget-templates.html
26. Restrict access to an S3 origin — OAC (AWS docs) — https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html
27. Free Tier guardrails / surprise-bill culprits incl. NAT Gateway (AWS Builder Center) — https://builder.aws.com/content/3JTAvjLDIBNw7dNKRG16TOht0WI/never-get-a-surprise-bill-again-the-ultimate-aws-free-tier-guardrails-guide
28. AWS RDS explained: private, security groups, backups (AWS Builder Center) — https://builder.aws.com/content/3L1zXRB7dBRAUtQa7jmy7DXVSKr/aws-rds-explained-launch-secure-and-scale-a-managed-database
29. RDS tips: safe and cheap, deletion vs stopping (AWS Builder Center) — https://builder.aws.com/content/3MUEJwIvCaoeA6ggbdDNX5B7WPB/amazon-rds-tips-to-keep-your-database-safe-and-cheap
30. Reliable event-driven systems: retries, idempotency, DLQs (AWS Builder Center) — https://builder.aws.com/content/3NTK8DlDG79gdLryoYfkH0fgmPQ/building-reliable-event-driven-systems-with-amazon-sqs-and-aws-lambda

*Additional architecture references consulted:* https://andrewaltimit.github.io/Documentation/docs/technology/aws/architecture.html · https://skills101.in/learn/cloud-devops/aws-core-services

---

## 6. Open questions for Abhinavvv / trainer (do not guess)

1. College AWS account: Free plan or Paid plan? Who owns root/billing? Is it in an Organization? Which region does the trainer require?
2. Does the trainer require live EC2+RDS, or is the mapped architecture + local demo sufficient for this assessment stage?
3. Is a custom domain required, or is the CloudFront default domain acceptable?
4. Email notifications: SNS email subscription sufficient, or must Lambda format/send via SES (which adds verification/sandbox steps)?
5. Demo device: laptop only, or phone projection too? (Decides how hard to prioritise mobile sticky-bar QA tonight.)
