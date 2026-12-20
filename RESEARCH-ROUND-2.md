# CaptureMoments V4.1 — Research Round 2

> **For:** Abhinavvv, solo secret backup, AWS Cloud Practitioner training.
> **Scope:** Deep R&D only. No code was edited for this document. It builds on
> `RESEARCH-AND-DESIGN-DECISIONS.md` (round 1: Airbnb/Apple/Pinterest structure,
> uniform cards, sticky booking, compare ≤3, WCAG 2.2 AA floor, CWV budget,
> AWS guardrails-first) and does not repeat it except where round 2 corrects,
> sharpens, or adds evidence.
> **Product promise being protected:** join waiting list for ₹0 → photographer
> assigned → only then 20% advance due → 80% balance before event → cancel only
> after confirming the photographer has been informed.
> **Method:** 17 web searches, ~45 sources consulted, 38 cited below. Vendor
> listings and studio guides are treated as *market signals, not truth*: prices
> are self-reported, samples are small, and several guides are SEO content.
> Where sources disagree, the range and the disagreement are shown.

---

## 0. Executive summary — what round 2 changes

1. **Our 20% advance is genuinely differentiated, not a mistake.** Indian
   wedding photography norm is **25–50% advance at booking** (WedMeGood listings
   overwhelmingly show “Takes 50% Advance”), usually non-refundable, balance
   before/on the event or before final delivery [1][2][3][4][5]. CaptureMoments
   asking ₹0 until assignment, then only 20%, is *more* customer-friendly than
   the market — say so plainly in the viva, and also name the trade-off:
   photographers bear date-blocking risk, so a real business would need a
   confirmation deadline for the advance (see §1.4).
2. **Seed base prices ₹19k–₹68k/day are defensible — with one labelling fix.**
   They sit inside budget-to-mid photo-only ranges and below photo+video
   medians (~₹60k/day median listed photo+video across 13 cities, Oct 2026
   sample) [6][7][8]. But our “Basic” is **4 hours**, not a wedding day.
   Calling it “per day” over-promises. Rename the unit to “from ₹X / package”
   or “Basic (4 hrs) from ₹X” everywhere (card, compare, booking).
3. **Delivery promises in seed data are unrealistic and must change.**
   Seed: 7/5/3 days including a lay-flat album in Standard. Market: edited
   gallery **8–14 weeks**, album **16–24 weeks**, teaser 24–48 hrs; some
   WedMeGood listings quote 10–45 weeks [9][10][11]. A 3-day premium delivery
   reads as fake to anyone who knows weddings. Fix: teaser 48 hrs, gallery
   4–6 weeks (still fast, believable for a small team), album 8–12 weeks —
   or explicitly label current numbers as demo placeholders in the viva.
4. **Cancellation needs a date-change path, not only cancel.** Market norm:
   advance non-refundable *or* carried to a new date once, subject to
   availability; full refund if the studio cancels [3][4][5][12]. Our
   “informed-photographer” rule is good and unusual; add “request date change”
   as a first-class, kinder alternative in copy (implementation can be
   deferred, the policy text cannot).
5. **Trust is a system, not a badge.** Urban Company’s lesson: verification,
   standardised upfront pricing, and platform accountability beat reviews
   alone [13]. WedMeGood/ShaadiSaga are mostly lead-generation directories —
   contact/reveal flows, vendor-archivable reviews, fake-portfolio complaints
   [11][14][15]. CaptureMoments’ verified-booking-only reviews + transparent
   money timeline + server-enforced rules is a stronger story; do not dilute
   it with an unexplained “Verified” badge on 10 of 12 photographers
   (currently `index < 10` in seed — arbitrary; either define criteria or
   remove).
6. **Portfolio: uniform grid for cards (round 1 stands), justified/masonry
   only inside profile, native `<dialog>` lightbox.** Mixed-orientation
   portfolios want masonry/justified rows; comparison wants uniform cells
   [16][17][18]. Lightbox must trap/return focus, support Esc/arrows, preload
   neighbours [18][19].
7. **Indian seasonality is muhurtham-compressed.** Demand concentrates on a
   small set of auspicious dates: late Nov–mid Dec, then Jan/Feb–mid Jul,
   with Chaturmas/Kharmas pauses; South India peaks Jan–Feb, May–Jun,
   Nov–Dec [20][21][22]. Telugu weddings are 2–3+ days, muhurtham can be
   pre-dawn, pellikuthuru/pellikoduku happen 1–2 days before at *both* homes
   [23][24][25]. Implication: multi-day + early-morning + two-location
   coverage is the real product; our date-range booking already fits — copy
   and packages should say so.
8. **AWS Free plan verified against AWS’s own pages.** New accounts:
   $100 at sign-up + up to $100 more, Free plan closes after 6 months or
   credit exhaustion, no charge unless upgraded to Paid, 90+ services,
   30+ always-free [26][27][28]. RDS Free-plan instances: db.t3.micro /
   db.t4g.micro [29]. Cost traps quantified in §4 (NAT ~$32.85–$40.88/mo
   idle, ALB ~$16–23/mo, public IPv4 $3.65/mo each).
9. **Performance/accessibility round 2 is implementation detail:** exact
   `srcset/sizes` discipline, one `fetchpriority="high"` per page, INP
   yield pattern, APG date-picker keyboard model, modal invariants
   (§5, §6). Nothing here needs a framework or a library.

---

## 1. Marketplace trust & conversion

### 1.1 What the references actually do

**WedMeGood / ShaadiSaga (now WeddingBazaar) — directories, not booking
platforms.** Profiles show per-day photo and photo+video prices, payment
terms (“Takes 50% Advance” on listing after listing), travel-cost terms,
delivery time, rating distribution, “been on WedMeGood since”, and
cancellation FAQs [1][11][30]. Contact is via message / view-contact /
enquiry — the transaction, contract, and payment happen off-platform.
WedSync’s Dec 2026 comparison notes WedMeGood has no booking/payment
tracking and that under some vendor programmes vendors can ask for reviews
to be archived (text hidden, stars may stay) [14]. A Jaipur listing’s
reviews include an explicit allegation of borrowed portfolio photos and
fake reviews [11] — anecdotal, but it names the exact trust failure of
open directories: unverified portfolios + unverified reviews.

**Urban Company — managed marketplace.** Trust was engineered, not
outsourced to reviews: ID/police verification, skill assessment, only
~25–30% of applicants accepted, standardised services with prices locked
upfront (no in-home negotiation), insurance, guaranteed refunds/re-service,
SOS/location features [13]. Ratings were “a signal, not the system” [13].
Caveats from the same reporting: partner-side disputes over commission/
blocking and customer complaints about upselling and cancellation fees
[31] — i.e. platform control creates platform accountability.

**Airbnb — escrow + policy proximity.** Guest pays the platform, host is
paid after check-in; reviews only after a completed stay; cancellation/
refund/fee breakdown sits next to the booking button, not in the footer;
rating + count + response rate shown together [32][33]. 2025 direction:
Strict cancellation removed for new listings, 24-hr free cancellation,
“Reserve Now, Pay Later” — flexibility converts, at the cost of more churn
[34]. That is directly relevant: our ₹0 waiting list is the wedding
equivalent of Reserve-Now-Pay-Later, with the same churn risk to manage.

### 1.2 Advance-payment norms (the key sanity check)

| Source type | Norm found |
|---|---|
| WedMeGood listings (Malappuram, Guntur, Nashik, Hubli, Dhanbad, Kolkata, Delhi, Jaipur, Mumbai) | “Takes 50% Advance” on nearly every profile sampled; one Nashik profile text says 25% while its structured field says 50% — inconsistency itself is a trust lesson [1][30] |
| Studio guides (ClickBook, Picsora, Zopkit, StudioOps, Brightdesk) | 25–50% at booking (30% common), second payment before/on event, balance before final delivery; advance usually non-refundable because the date was held [2][3][4][5][35] |
| Worked contract example | 30% signing / 40% before first event / 30% before delivery [5] |
| Sliding-scale policy example | >90 days: booking amount retained; 90–46d: +25% of remainder; 45–15d: +50%; ≤14d: full fee [12] |

**Verdict:** CaptureMoments 0% → 20% → 80% is below market advance and
later than market timing. Keep it — it is the differentiator — but copy
must acknowledge *why* it is safe for the photographer too, otherwise a
trainer who knows weddings will ask “who blocks the date for free?”
Answer to build in: assignment holds the date; advance due within a stated
window (e.g. 48 hours) after assignment or the hold is released back to
the waiting list. That mirrors studio practice of holding a date briefly,
following up, then releasing it if the advance does not arrive [4].

### 1.3 Cancellation norms

- Client cancels: no refund / date adjustment only is the most common
  WedMeGood FAQ answer; partial/full refund exists but is rarer [1][30].
- Studio cancels: full refund is the common promise [1][3][12].
- Postponement: one date change, advance carried over, subject to
  availability, often within 12 months [3][4][12]. One listing: postpone
  >40 days prior = full carry-forward; within 40 days = 10–15% extra [1].
- Explain before payment, in writing, on the quotation [3].

**Gap in CaptureMoments today:** cancel-after-informing is enforced, but
there is no stated refund/date-change policy attached to the 20% advance,
and no distinction between cancelling while on the waiting list (₹0 paid,
should be frictionless) vs after assignment (advance due/paid). Policy
text must cover both states separately.

### 1.4 Trust signals — adopted / rejected

Adopt (near the CTA, per Airbnb proximity lesson [33]):
rating **with count** + distribution, response time, languages, equipment,
package inclusions/exclusions, delivery timeline, travel-cost term
(“outstation travel & stay borne by client” is standard WedMeGood copy
[1] — we currently say nothing; silence reads as “included”), cancellation
+ date-change policy, money timeline. Verified-booking label on reviews
(verification is the strongest single review-trust signal; badges raise
credibility ~15–30% in cited consumer research [36]).

Reject: fake urgency, homepage discounts (round 1), “10,000 happy
customers” counters, unexplained Verified badges, archivable/hideable
reviews, hover-only actions, contact-reveal dark patterns (“View Contact”
gating [30] is a lead-gen pattern, not a booking pattern).

Defer: escrow/real payments, insurance/guarantee, ID verification of
photographers, two-sided reviews (Airbnb-style mutual review [32] is
interesting for photographer safety but out of scope for viva).

---

## 2. Photography portfolio presentation

- **Layout by task:** uniform grid = compare/scan (products, teams,
  portfolios with metadata); masonry = mixed portrait/landscape without
  cropping; justified rows = large wedding/event sets; square grid =
  portrait/product; slideshow = fine art [16][17]. Round 1 decision
  stands: uniform cards for the 12-photographer listing; masonry/justified
  acceptable *inside* a profile portfolio where browsing, not comparing,
  is the task.
- **Masonry costs:** CSS columns fill top-to-bottom then left-to-right, so
  visual order ≠ DOM/tab/screen-reader order; chronological wedding-story
  order reads oddly [17][18]. If used, captions must not depend on sequence,
  and keyboard order must be tested. Native CSS masonry is still settling
  across browsers in 2026 [17] — do not depend on it.
- **Aspect ratios:** cards 4:3 or 3:2 with `aspect-ratio` + `object-fit:
  cover` [16][17]; portfolio thumbnails keep native ratio (masonry) or
  3:2 uniform [18]. Reserve space with `width`/`height` or `aspect-ratio`
  on *every* image — missing dimensions are the largest CLS source in
  image-heavy pages [18][19].
- **Thumbnail sizing:** serve ~2× rendered width max; lightbox full view
  1600–2000px, ~120–250 KB target; images are 70–85% of page weight on
  portfolio pages [17]. Loading 2400px originals into 280px slots is the
  classic failure [17] — check Unsplash URL parameters actually request
  card-sized variants.
- **Lightbox UX:** native `<dialog>` + `showModal()` baseline; Esc closes,
  ←/→ navigate, focus trapped inside and restored to the thumbnail, body
  scroll locked, labelled dialog, preload prev/next neighbours, captions
  visible, counter (“3 / 8”) [16][18][19]. A lightbox a keyboard user
  cannot escape is worse than none [18].
- **Alt text:** meaningful per photo (event + city + moment), not filename,
  not repeated caption verbatim; decorative images `alt=""` [16].

---

## 3. Indian wedding/event market specifics

### 3.1 Seasonality & muhurtham compression

- Two windows: late Nov–mid Dec and Jan/Feb–mid Jul; Chaturmas pause
  (~mid Jul–Nov, no muhurats Aug–Oct in 2026/27 North-Indian panchang),
  Kharmas pause mid-Dec–mid Jan [20][21][22]. Drik Panchang counts cited:
  59 muhurat dates in 2026, 96 in 2027 [21].
- Regional peaks differ: South India Jan–Feb, May–Jun, Nov–Dec; Goa/Kerala
  Nov–Feb (monsoon Jun–Sep needs indoor backup); Rajasthan Oct–Mar [20][21].
  Tamil/Kerala calendars differ from North-Indian lists [22] — never hardcode
  “auspicious dates” in the app; at most, show a generic “peak season books
  early” hint.
- Peak Saturdays book 9–12 months ahead (popular candid photographers
  12–18 months; destination palaces 12–18+ months) [9][10][21]. Our
  tomorrow-onwards booking is fine for birthdays/fests/portraits; wedding
  copy should encourage early enquiry without fake urgency (“Muhurtham
  dates fill first — joining the waiting list costs ₹0” is honest).

### 3.2 Telugu wedding structure (home-market relevance: Tirupati/Hyderabad)

- Sequence: pelli choopulu → nischitartham (lagna patrika fixes date +
  muhurtham) → pasupu kottadam → pellikuthuru/pellikoduku (Telugu haldi,
  1–2 days before, separately at both homes) → snathakam/kashi yatra →
  kanyadanam → **jeelakarra bellam at the exact muhurtham** → mangalya
  dharanam → talambralu → saptapadi → appagintalu; grihapravesam/Satyanarayana
  vratham after [23][24][25].
- Usually 2–3 days (traditional 3–5; city families compress to 2) [23][25].
- Muhurtham frequently 4–11 am, sometimes pre-dawn/midnight, fixed by
  horoscope/panchangam and not negotiable [24][25]. Photographer must be
  present *before* dawn, at two homes the day before, and know where to
  stand during rituals (our Meera/Karthikeya bios already gesture at this —
  good).
- Product implications: (a) multi-day range booking is essential — already
  enforced server-side; (b) package “hours” must be interpretable across
  split functions (e.g. 4 hrs cannot cover pellikuthuru + wedding);
  (c) event list could name “Pellikuthuru/Pellikoduku” under
  Haldi/Mehendi/Sangeet in helper text for Telugu users; (d) start-time
  field matters (pre-dawn muhurtham) — defer if needed, but booking notes
  should prompt “muhurtham time, if fixed”.

### 3.3 Price sanity check — seed ₹19k–₹68k

Evidence (all self-reported/SEO-guide grade; treat as bands, not truth):

| Benchmark | Figure |
|---|---|
| WedMeGood-listed photo+video, 13 cities, Oct 2026 sample (n=260) | Median ₹60k/day, middle half ₹45k–₹80k [6] |
| City medians (photo+video/day) | Kochi ₹80k, Mumbai ₹72.5k, Jaipur ₹72.5k, Hyderabad ₹62.5k, Bengaluru ₹57.5k, Chennai ₹52.5k [6]; Goa ₹87.5k, Udaipur ₹77.5k (destination lists, before travel/stay) [6] |
| Budget/local studio | ₹15k–₹50k/day; ₹50k–₹1.5L per 2–3 day wedding [7]; another guide ₹25k–₹60k/day budget, ₹80k–₹1.8L mid [8] |
| Mid-tier | ₹40k–₹1.2L/day, ₹1.5L–₹4L full wedding [7] |
| Candid shooter alone / traditional alone | ₹35k–₹90k/day / ₹12k–₹25k/day [8] |
| Tirupati listings (WeddingWire) | 1-day photo+video ₹50k–₹75k band; starting-at ₹50k–₹65k; 2-day ₹80k–₹1.8L depending on studio [37][38][39] |
| Hyderabad premium listings | 1-day ₹75k–₹1.99L bands; starting ₹77k–₹1.7L [40][41] |
| Tier-2 (Jaipur/Chandigarh/Kochi) vs metro | Comparable quality 15–25% lower [42] |
| Destination uplift | Venue-city quotes 50–100% above home-city rate when crew travels in; travel+stay+per-diem extra [7] |

Seed assessment per photographer (Basic = 4 hrs, 1 photographer, 60 edits):

- **Tirupati ₹24k (Karthikeya):** plausible as photo-only Basic; below
  Tirupati photo+video starting prices, which is correct for photo-only.
  Standard ₹38k / Premium ₹58k per day still below local photo+video
  2-day totals — believable, even “honest pricing” as his bio claims.
- **Hyderabad ₹52k / ₹22k:** ₹52k sits just below Hyderabad photo+video
  median ₹62.5k [6] — right zone for a 9-year lead; ₹22k for baby-shower/
  birthday specialist is correctly *not* wedding-priced.
- **Udaipur ₹68k, Jaipur ₹58k, Goa ₹48k, Mumbai ₹62k:** all below
  destination/metro photo+video medians [6] — defensible as photo-only
  lead-photographer rates, *provided* travel/stay exclusion is stated.
  Premium tier (2.4×) reaches ₹1.63L/day Udaipur — inside premium-boutique
  bands [7][8][42], so the multiplier does not produce absurdity.
- **Bengaluru ₹19k (college fest/portrait, 4 yrs):** correctly the floor;
  student/fest pricing below wedding bands is a feature.
- **What does not survive scrutiny:** (1) “per day” label for 4-hour Basic;
  (2) delivery 3–7 days incl. album (market 8–14 wks gallery, 16–24 wks
  album [9][10]); (3) 450 edited photos + film + album in 3 days;
  (4) no travel/stay term; (5) same package structure for a college fest
  and a 3-day wedding. Fix copy/seed numbers, keep base prices.

### 3.4 Deliverables & booking lead time (copy reference)

Standard: private online gallery 500–1,200 edited images (full wedding),
teaser 60–90s within 24–48 hrs, hi-res downloads, printed album 16–24 wks
[9][10]. Portrait sessions: ₹15k–₹60k Mumbai, delivery 1–3 wks, teaser
48–72 hrs [43]. Use these to rewrite package features credibly.


---

## 4. AWS: Cloud Practitioner architecture + credit-based Free plan

### 4.1 Verified Free-plan facts (AWS primary sources first)

- New customers: **$100 credits at sign-up + up to $100 more** for exploring
  key services; **Free plan closes 6 months after opening or when credits
  run out, whichever first; no charges unless converted to Paid plan**
  [26][27][28].
- Free plan: **90+ services** (one AWS page says 100+ incl. EC2, S3,
  DynamoDB, Lambda, Bedrock [44]); Paid plan: all services. **30+ always-free**
  services with monthly limits on both plans [26][27].
- Activity credits ($20 each, check the Explore AWS widget — list changes):
  EC2 launch, Bedrock playground, AWS Budgets, Lambda function URL,
  RDS/Aurora create, DynamoDB table; activities (except Budgets) themselves
  consume credits; cannot earn after joining an Organization / Control Tower
  / activating advanced features [45][46]. **College-account implication:**
  if the college account is in an Organization, activity credits may be
  unavailable — verify before promising $200.
- Eligibility is one-shot: having/ever having had an AWS account makes a
  person ineligible for Free plan/credits [45]. Legacy (pre-15 Jul 2025)
  accounts stay on legacy terms and cannot get new credits [45][46].
- **RDS on Free plan:** db.t3.micro and db.t4g.micro for MySQL/PostgreSQL/
  MariaDB/SQL Server Express; Aurora PostgreSQL Serverless up to 4 ACU +
  1 GiB [29]. So our RDS MySQL mapping is Free-plan-eligible at micro size —
  credits still burn while it runs; “eligible” ≠ “free forever”.
- EC2 Free-Tier-eligible types listed in secondary summary: t3/t4g micro+
  small, c7i-flex.large, m7i-flex.large, t8i/t9g micro+small [46] — verify
  in console at launch; do not quote from memory in the viva.
- S3 has no separate always-free storage allowance for new accounts;
  usage draws credits [46]. Lambda (1M req + 400k GB-s), SNS, CloudFront
  (1 TB + 10M req), DynamoDB 25 GB remain always-free style allowances
  [47] — our SNS+Lambda+CloudFront layers are effectively free at demo
  volume; EC2+RDS+S3 are the credit burners.

### 4.2 Cost traps, quantified (idle = still billing)

| Trap | Idle cost | Source |
|---|---|---|
| NAT Gateway | $0.045/hr us-east-1 ≈ **$32.85/mo** + $0.045/GB; Mumbai $0.056/hr ≈ **$40.88/mo** + per-GB [48][49] | Never create for this project; public subnet for EC2, private RDS needs no NAT for inbound app traffic |
| Application Load Balancer | $0.0225/hr ≈ $16.43/mo no-traffic (us-east-1); Mumbai example $23.29/mo with 1 LCU [48][49] | Single EC2 needs no ALB |
| Public IPv4 (in-use or idle, since 1 Feb 2024) | **$0.005/hr = $3.65/mo each** — EC2 public IP, Elastic IP, each ALB AZ, NAT EIP, public RDS [48][50] | Count IPs; release EIPs; RDS public access No also saves this |
| RDS Multi-AZ | ~2× instance (db.t3.medium Mumbai $0.098 → $0.196/hr) [49] | Single-AZ for student deployment; name Multi-AZ as scale-up |
| Cross-AZ transfer | $0.01/GB each direction ($0.02 round trip) [48][51] | Keep EC2+RDS same AZ where possible |
| Data transfer out | First 100 GB/mo free (aggregated), then per-GB; CloudFront origin fetch from AWS origins free [49][51] | CloudFront in front of S3; don't serve photos from EC2 |
| CloudWatch Logs | ~$0.50/GB ingested, $0.03/GB-mo stored [52] | Set retention 7–14 days |
| Secrets Manager / KMS | $0.40/secret-mo, $1/key-mo [52] | Small but nonzero; Parameter Store for non-secrets |
| Orphan EBS/snapshots | gp3 ~$0.08/GB-mo, snapshots ~$0.05/GB-mo [52] | Teardown checklist (round 1 §3.5 stands) |
| RDS stopped | Auto-restarts after 7 days (round 1) | Delete, don't stop, at project end |

Worked intuition for viva: one NAT gateway left for a month in Mumbai
(~$41) burns ~20% of the maximum $200 credits doing nothing. That single
sentence demonstrates cost-optimization pillar understanding better than
any architecture diagram.

### 4.3 Budgets/alerts guardrails (order of operations)

1. Billing preferences: enable **Free Tier alerts** + **CloudWatch billing
   alerts** with a monitored email [53][54].
2. **Zero-spend budget** (alerts above $0.01 / past Free Tier) **+ monthly
   cost budget** with actual 50%/80% and **forecasted 100%** alerts;
   forecast warns before crossing but needs usage history, so on a brand-new
   account it may not fire immediately [53][54][55].
3. **CloudWatch billing alarm** on `EstimatedCharges` — metrics exist only
   in **us-east-1**; SNS subscription must be confirmed or it fires silently
   [53][54].
4. Budgets **alert, they do not stop resources** by default (Budget Actions
   can stop EC2/RDS only if explicitly configured); billing data updates a
   few times a day — safety net, not real-time cap [54][55].
5. Tag `Project=CaptureMoments`, activate cost-allocation tags, Cost
   Explorer check 24 hrs after deploy, Cost Anomaly Detection if available
   [54]. Creating a Budgets budget is itself a $20 activity credit [45] —
   guardrails literally pay.
6. Cleanup: written teardown list with resource IDs before deploy; check
   all regions; keep budgets/alarm after teardown as proof of zero burn
   (round 1 §3.5).

### 4.4 CLF-C02 mapping (exam-relevant framing)

CLF-C02 current as of Dec 2026, no successor announced; domains:
Cloud Concepts 24%, Security & Compliance 30%, Cloud Technology &
Services 34%, Billing/Pricing/Support 12% [56][57]. Map CaptureMoments
explicitly: shared responsibility shifts per service (patch OS on EC2 =
ours; patch DB engine on RDS = AWS; Lambda runtime = AWS, code/permissions
= ours) [56][57]; Well-Architected six pillars with one project example
each (cost optimization = no NAT/ALB; security = private RDS + IAM roles;
reliability = RDS backups, honest single-AZ trade-off; performance =
CloudFront; operational excellence = structured logs/alarms; sustainability
= right-sized micro instances, delete when done). Coding/architecture
design are out of CLF-C02 scope [57] — the viva rewards service-selection
reasoning, not code depth.

---

## 5. Web performance — Core Web Vitals for image-heavy vanilla sites

Thresholds unchanged: **LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 at 75th percentile**,
mobile/desktop separate; INP replaced FID 12 Mar 2024 [58][59]. ~48% of
mobile sites passed all three in 2025 Web Almanac data [59] — passing is a
credible differentiator, claiming field data without real users is not.

**LCP (usually hero/card image):** most failures are discovery/priority,
not file size [58]. Rules: LCP image as real `<img>` in HTML (not CSS
background/JS-injected), **exactly one** `fetchpriority="high"` per page,
never `loading="lazy"` on it (adds ~200–500ms), right-size via
`srcset`+`sizes`, AVIF/WebP with JPEG fallback via `<picture>` [60][61][62].
` sizes` must describe rendered layout width; omitting it defaults to
100vw and over-downloads thumbnails [60][62]. Provide widths up to ~2×
largest display size, stop there [60].

**CLS:** `width`+`height` on every image (browser reserves aspect-ratio
box), CSS `aspect-ratio` where crop changes by viewport, reserve space for
sticky bars/banners, `font-display: swap` with metric-compatible fallback
[58][60][61]. Shifts within 500ms of interaction are excluded — remaining
CLS is content moving on its own [58].

**INP:** long task = >50ms main-thread block; interaction = input delay +
processing + presentation [63][64]. Pattern: do visible work first, yield
(`scheduler.yield()` with `setTimeout(0)` fallback), defer logging/prefetch/
non-urgent rendering; chunk loops with ~8–40ms deadlines; debounce search;
batch DOM writes; passive listeners [63][64][65]. Vanilla JS advantage:
no hydration long task. Risk points in CaptureMoments: filter/sort render,
calendar render, compare render, lightbox open — each should paint
feedback (pressed state / skeleton / dialog) before heavy work.

**Budgets to adopt (lab, throttled mobile):** above-fold payload <900 KB
[17]; total JS compressed <200 KB (we should be far under); hero image
sized to slot; Lighthouse LCP/CLS/TBT recorded and labelled *lab*, not
field [58][59].

---

## 6. Accessibility — WCAG 2.2 AA practical checklist

Round 1 floor stands (4.5:1 / 3:1, focus-visible, 44px targets,
reduced-motion, never colour-alone). Round 2 adds component invariants:

**Modals/lightbox/booking dialog:** background inert, deterministic initial
focus, Tab containment in top dialog only, Esc closes, focus returns to
invoker; native `<dialog>.showModal()` is lowest-risk baseline (top layer,
inert background, `::backdrop`, Esc via `cancel`) [66][67]. Never
`aria-hidden` a background containing focusable elements [66]. Non-modal
popovers/menus must *not* trap focus [66].

**Calendar/date picker (APG pattern):** dialog wrapping `role="grid"`;
roving tabindex (one Tab stop for whole grid); arrows ±1 day / ±1 week,
Home/End week bounds, PageUp/Down month, Shift+PageUp/Down year;
`aria-selected` only on selected cell; day accessible names include full
date + availability (“14 December 2026, unavailable”); trigger name updates
to “Change date, …” after selection; typed entry always available alongside
calendar [68][69][70]. Unlabeled div cells fail 4.1.2 + 2.1.1 at once [68].

**Forms:** visible `<label for>` (placeholder is not a label), instructions
before the field, errors tied via `aria-describedby` + `aria-invalid`,
specific fix text, never colour-alone, don't clear entered data, don't
disable submit to signal invalidity [67][71]. New-in-2.2: 3.3.7 Redundant
Entry (don't re-ask known info), 3.3.8 Accessible Authentication (allow
paste/password managers, no cognitive test), 3.2.6 Consistent Help,
2.4.11 Focus Not Obscured, 2.5.8 Target Size ≥24px AA (adopt 44px touch)
[66][67].

**Contrast/motion/reflow:** check light *and* dark themes incl. muted text,
placeholders, disabled states, text-over-photo scrims, star icons, calendar
states, focus ring ≥3:1 [67][71]; `prefers-reduced-motion` removes
parallax/large travel/autoplay; usable at 320px + 200% zoom, no
`user-scalable=no` [71]. Automation catches roughly a third of issues —
keyboard-only + screen-reader smoke test (NVDA/Chrome, VoiceOver/Safari,
TalkBack/Chrome combos [67]) is required, not optional.

**Status announcements:** one persistent `role="status"` polite live region
existing before updates; clear-then-set; cap ~1 announcement / 2s [67].
Announce: filter result count, added-to-compare, waiting-list joined,
assignment/advance-due state changes.

---

## 7. Decision table — adopted / rejected / deferred

| # | Decision | Status | Why | Where it applies |
|---|---|---|---|---|
| R2-1 | Keep ₹0 → 20% → 80%; market it as below-market advance (norm 25–50% upfront) | **Adopted** | Differentiator verified against listings/guides [1][2][3] | Homepage, profile sticky panel, booking, viva |
| R2-2 | Advance due within stated window (e.g. 48 hrs) after assignment or hold released | **Adopted (policy); deferred (automation)** | Protects photographer date-blocking risk; mirrors studio hold/release practice [4] | Booking confirmation copy; admin queue later |
| R2-3 | Separate policy for waiting-list cancel (frictionless, ₹0) vs post-assignment cancel (informed + advance terms) | **Adopted** | Two different money states need two rules [3][12] | Cancel dialog, FAQ/policy text |
| R2-4 | Add date-change/postponement path (once, subject to availability, advance carried) | **Adopted (copy); deferred (full flow)** | Market norm; kinder than cancel-only [3][4][12] | Profile policy, booking detail |
| R2-5 | State travel/stay exclusion for outstation/destination | **Adopted** | Standard term; silence implies included [1][7] | Packages, booking summary |
| R2-6 | Rename “per day” → package unit with hours (Basic 4 hrs) | **Adopted** | 4 hrs ≠ wedding day; honesty + comparison fairness | Cards, compare, booking, admin |
| R2-7 | Keep seed base prices ₹19k–₹68k | **Adopted** | Inside budget-mid photo-only bands, below photo+video medians [6][7][37] | seed.js (no change) |
| R2-8 | Rewrite delivery promises (teaser 48h, gallery weeks, album weeks) | **Adopted** | 3–7 days incl. album is not credible [9][10] | seed packages, profile |
| R2-9 | Define Verified criteria or remove badge; no arbitrary 10/12 | **Adopted** | Unexplained badges destroy the trust story [13][14] | Cards, profile, seed |
| R2-10 | Verified-booking-only reviews, rating+count+distribution, no hideable reviews | **Adopted (round 1, reaffirmed)** | Strongest review-trust signal [36]; directory failure mode [11][14] | Reviews, sorting |
| R2-11 | Escrow, insurance/guarantee, photographer ID verification, mutual reviews | **Deferred** | Real-business features; out of viva scope [13][32] | Roadmap/viva future work |
| R2-12 | Uniform card grid; masonry/justified only inside profile portfolio | **Adopted (round 1, reaffirmed)** | Compare vs browse tasks differ [16][17] | Listing, profile gallery |
| R2-13 | Native `<dialog>` lightbox: Esc/arrows, focus trap+return, preload neighbours, counter+captions | **Adopted** | APG/modal invariants [18][66] | Portfolio lightbox |
| R2-14 | Hardcode muhurtham/auspicious dates or peak pricing | **Rejected** | Calendars differ by region/community; fake precision [20][22] | — (generic early-booking hint only) |
| R2-15 | Telugu-aware helper copy (pellikuthuru/pellikoduku, muhurtham time prompt, multi-day) | **Adopted** | Home market; 2–3 day, pre-dawn, two-home reality [23][24] | Event helper text, booking notes |
| R2-16 | AWS: verify plan/credits/Organization before deploy; Budgets activity first | **Adopted** | Credits/eligibility depend on account type [26][45][46] | Deploy playbook, viva |
| R2-17 | No NAT/ALB/Multi-AZ/idle IPv4; single-AZ RDS micro; CloudFront+S3 private | **Adopted (round 1, quantified)** | Idle traps burn credits [48][49][50] | AWS deployment |
| R2-18 | Fully serverless rewrite (Lambda+DynamoDB) | **Rejected for this project** | Trainer mapping is EC2/RDS; mention as alternative [47] | Viva only |
| R2-19 | One `fetchpriority="high"`, srcset/sizes discipline, dimensions everywhere, INP yield pattern | **Adopted** | LCP/CLS/INP evidence [58][60][63] | Frontend images/handlers |
| R2-20 | APG calendar keyboard model + typed-date alternative | **Adopted** | 2.1.1/4.1.2 compliance [68][69] | Availability calendar, booking form |
| R2-21 | Framework rewrite / animation library / masonry library | **Rejected** | INP + learning risk, no user gain at this scale [17][63] | — |

---

## 8. Prioritized changes for frontend / backend streams

### P0 — before demo (copy/data honesty, small diffs)
1. **Frontend+seed:** “per day” → “Basic (4 hrs) from ₹X” (or “from ₹X /
   package”) on cards, compare, profile, booking, admin. [R2-6]
2. **Seed:** deliveryDays/features → teaser 48 hrs, gallery 4–6 wks,
   album 8–12 wks (Standard/Premium differentiated); remove “450 photos +
   film + album in 3 days”. [R2-8]
3. **Frontend:** policy block near booking CTA: money timeline + 48-hr
   advance window + waiting-list vs post-assignment cancellation +
   date-change once + travel/stay excluded. Identical wording everywhere.
   [R2-2..5]
4. **Seed/frontend:** Verified badge criteria defined in UI tooltip/copy
   or badge removed; “Rising Talent” defined likewise. [R2-9]
5. **Frontend:** exactly one `fetchpriority="high"` (hero/LCP), all other
   images lazy+async decoding, `width`/`height` or `aspect-ratio` on every
   image, card-sized Unsplash variants (no 2400px in 280px slots). [R2-19]

### P1 — demo quality (interaction correctness)
6. **Frontend:** lightbox as native `<dialog>`: focus trap/return, Esc,
   arrows, counter, captions, neighbour preload, scroll lock. [R2-13]
7. **Frontend:** calendar APG keyboard model (roving tabindex, arrows,
   Home/End, PageUp/Down), full-date+availability accessible names, legend,
   typed-date alternative enforcing same rules. [R2-20]
8. **Frontend:** modal invariants for booking/cancel/compare dialogs;
   persistent `role="status"` announcements; focus-not-obscured with sticky
   bars (`scroll-padding`). [§6]
9. **Frontend:** INP hygiene — feedback-first handlers, yield before heavy
   render, debounce search, batch DOM writes. [R2-19]
10. **Backend:** booking notes prompt for muhurtham time / split functions;
    event helper text naming pellikuthuru/pellikoduku. [R2-15]
11. **Backend:** ensure cancel endpoint distinguishes waiting-list vs
    confirmed states in response/copy; date-change request recorded as
    notification event even if manual. [R2-3, R2-4]

### P2 — AWS phase / post-demo
12. **AWS:** account-type verification checklist (plan, credits, expiry,
    Organization, region) before any resource; Budgets (zero-spend +
    monthly forecast) + billing alarm us-east-1 + tags first. [R2-16]
13. **AWS:** EC2 micro + RDS db.t3/t4g.micro single-AZ private, S3 private
    + CloudFront OAC, SNS+Lambda idempotent notifications, log retention,
    teardown list with IDs. No NAT/ALB/Multi-AZ. [R2-17]
14. **Deferred roadmap (viva future work):** real payments/escrow, advance
    deadline automation, photographer verification, mutual reviews,
    Bayesian rating sort, SSR. [R2-11]

---

## 9. Sources (38 cited; URLs verbatim from search results)

Marketplace / advance / cancellation:
[1] https://www.wedmegood.com/profile/chayamughi-3287090 ·
https://www.wedmegood.com/profile/ML-Photography-2204610 ·
https://www.wedmegood.com/profile/Chetan-Katwe-Photography-4651892
[2] https://clickbook.si/blog/photography-advance-payment-india/
[3] https://app.picsora.in/blog/photography-advance-payment-cancellation-policy
[4] https://www.staging.zopkit.com/blog/how-to-take-an-advance-for-wedding-photography-and-how-much
[5] https://www.studioops.in/tools/photography-contract-template
[11] https://www.wedmegood.com/profile/Talking-Frames-by-Lakhan-Duaa-906571
[12] https://www.aavirafilms.com/refund-policy
[13] https://yourstory.com/2026/02/urban-company-built-trust-indias-home-services-market
[14] https://www.wedsync.in/blogs/find-wedding-vendors-india
[30] https://www.wedmegood.com/profile/Aniket-Mazumdar-Photography-60123 ·
https://www.wedmegood.com/profile/Abhishek-Kabra-Photography-555777
[31] https://swadeshiapps.com/e-commerce/urban-company
[32] https://www.1raft.com/blog/how-to-build-app-like-airbnb
[33] https://www.tourkora.com/en/news/airbnb-website-design-global-operations
[34] https://www.rentalscaleup.com/airbnb-2026-predictions-what-hosts-managers-must-prepare-for/
[35] https://brightdesk.app/blog/photography-contract-guide
[36] https://veldsystems.com/blog/building-review-rating-system-users-trust

Portfolio / images:
[16] https://www.expressjs.org/build-a-css-grid-image-gallery-with-masonry-and-a-lightbox/
[17] https://www.fatcowwebdesign.com/how-to-design-a-website-image-gallery-that-loads-fast-grid-layouts-lightbox-ux-and-lazy-loading/
[18] https://photoview.io/articles/responsive-gallery-layouts
[19] https://www.uttamthapa.com/blog/building-virtualized-masonry-layouts-lightbox-previews-react

Seasonality / Telugu / pricing:
[6] https://fotobee.in/blog/wedding-photographer-cost-india
[7] https://velvetknot.in/wedding-photographer-cost-india/
[8] https://www.photofav.in/blog/how-much-do-photographers-charge-for-wedding-in-india
[9] https://tovstudiophoto.com/wedding-photographers-bangalore/
[10] https://tovstudiophoto.com/wedding-photographers-delhi/
[20] https://www.onlinehotelier.com/tools/demand-calendar/
[21] https://www.studioeventz.com/blogs/shaadi-season-best-months-indian-wedding-by-region ·
https://www.studioeventz.com/faqs/auspicious-dates-seasons
[22] https://itsmy.wedding/blog/wedding-season-in-india ·
https://www.vastraheritage.com/wedding-season-guide
[23] https://hellobiodata.com/blog/wedding-traditions/telugu-wedding-rituals
[24] https://myshaadhilink.in/blog/telugu-wedding-rituals
[25] https://www.planme.club/articles/telugu-wedding-events-in-order ·
https://weddingdc.net/telugu-wedding-rituals-and-functions/ ·
https://www.ayyappatenthouse.com/blog-pre-wedding-events.html
[37] https://www.weddingwire.in/wedding-photographers/chayachitra-studios--e427528
[38] https://www.weddingwire.in/wedding-photographers/our-story-films--e495211
[39] https://www.weddingwire.in/wedding-photographers/sri-day-&-night-photography-tirupati--e487352
[40] https://www.weddingwire.in/wedding-photographers/a-studio-by-shivanaagulapally--e89204
[41] https://www.weddingwire.in/wedding-photographers/stories-by-srinivas-putta--e491609 ·
https://www.weddingwire.in/wedding-photographers/ravi-varma-photography--e15117
[42] http://smorio.com/blog/wedding-photography-cost-in-india/
[43] https://tovstudiophoto.com/portrait-photographers-mumbai/

AWS:
[26] https://aws.amazon.com/free/free-tier-faqs/
[27] https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html
[28] https://aws.amazon.com/free/index.md
[29] https://aws.amazon.com/rds/free/
[44] https://aws.amazon.com/start-here
[45] https://dev.to/unifiedpathmedia/aws-free-tier-in-2026-whats-actually-free-and-what-quietly-suspends-your-account-2aoh
[46] https://startupcredits.fyi/blog/aws-free-tier/ ·
https://fastero.com/blog/aws-free-tier
[47] https://builder.aws.com/content/3IQ2c19Fk9N0wQdSXz5zvpp4QwK/what-aws-actually-gives-you-for-free-in-and-how-to-set-it-up-right
[48] https://www.ajayk.sh/blog/why-is-my-aws-bill-so-high-2026/
[49] https://zenocloud.io/blog/aws-cost-india/
[50] https://leanopstech.com/blog/elastic-ip-public-ipv4-cost/
[51] https://awsglossary.org/terms/data-transfer-costs
[52] https://adriandato.com/en/blog/aws-services-that-quietly-charge-you/
[53] https://builder.aws.com/content/3L82gUpyDXj074HGYJcKZ8SpJrV/set-up-aws-budgets-and-billing-alarms
[54] https://builder.aws.com/content/3N79e3SRJBGB8dXFr1pFAIUPvSL/cost-guardrails-for-your-aws-learning-account-budgets-billing-alarms-and-free-tier-alerts
[55] https://stepstocloud.com/aws-billing-alert/
[56] https://useracademy.manageengine.com/blogs/post/aws-cloud-practitioner-study-guide?src=ME_User_Academy
[57] https://certslibrary.com/blog/clf-c02-exam-domains-and-question-types ·
https://builder.aws.com/content/3JVfVdpr604yuzONrP1Wod7X8qc/aws-cloud-practitioner-clf-c-the-intermediate-learners-prep-guide

Performance / accessibility:
[58] https://rgdev.studio/resources/blog/core-web-vitals-2026/
[59] https://www.sterlingai.sg/guides/core-web-vitals-for-business-websites/
[60] https://rgdev.studio/resources/blog/image-optimization-guide/
[61] https://devbench-roan.vercel.app/blog/modern-responsive-images-2026
[62] https://dev.to/pansuriyasagar/image-performance-in-2026-avif-srcset-sizes-and-fetchpriority-done-right-23fe
[63] https://hadimobarra.github.io/blog/taming-inp-interaction-to-next-paint/
[64] https://www.danny.engineering/article/interaction-to-next-paint-inp-measuring-and-fixing-slow-interactions
[65] https://artechio.com/blog/improve-inp-long-tasks/
[66] https://www.tareksec.dev/notes/ai-design-mvecctfg-1qal
[67] https://www.tareksec.dev/notes/ai-design-mvfurht2-9r4h
[68] https://quietramp.com/notes/accessible-date-pickers-ecommerce-scheduling.html
[69] https://www.a11yman.com/components/date-picker
[70] https://dx-playbook.toyota-europe.com/cds/components/forms/date-picker-pages/accessibility/
[71] https://skillmd.com/skills/chadixearth/web-accessibility ·
https://skillmd.com/skills/dresar/accessibility-wcag

*Honesty note:* pricing/seasonality guides are largely SEO/studio content and
listing prices are self-reported; they establish bands and norms, not exact
market truth. AWS facts were cross-checked against aws.amazon.com/docs
primary pages [26][27][28][29]. No code files were edited for this document.
