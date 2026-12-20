# CaptureMoments V4.5 — Transparent Glass + Perceived Motion

Live QA of V4.4 (Chrome, 1278px) verdict: glass was frosted-matte, not
transparent. Shells read 80–85% opaque milky; fields, cards, booking
card and profile sheet body were solid; motion existed in code but was
barely perceived (anchor jumps, theme flash, weak hover, invisible
cursor light, entrances already finished). Abhinavvv asked explicitly
for a **transparent glass effect**, smooth buttery animation, no
stuttering/jumping. V4.5 is §28 appended to `styles.css` plus small
JS edits; no feature changes.

## Why V4.4 looked milky

Shell α.64 alone is not 85% opaque — but V4.4 stacked three lightening
layers on top of it: a tint gradient starting at white .42, a caustic
layer at white .34, and `brightness(1.06)`. Combined, most of the
backdrop was washed out. Inner fields were 84–88% solid surface, cards
100% solid. V4.5 attacks the stack, not just the shell alpha.

## Opacity values (V4.4 → V4.5)

| Surface | V4.4 | V4.5 light | V4.5 dark |
|---|---|---|---|
| Glass shell (header/filter/search/modal/sheet/booking/tray/collage) | .64 / .68 | **.42** | **.48** |
| Glass strong (small modals, toast) | .82 / .86 | **.58** | **.62** |
| Fields/inputs/selects/stepper/check-row | .84–.88 solid | **.38** white | **.42** dark |
| Hero-search fields | .58 | **.34** | **.38** (field token) |
| Nav pill / icon buttons / chips / ghost buttons | .52–.66 | **.28–.34** | **.30–.36** |
| In-flow cards (photographer/city/step/recent/pkg/review/fact/…) | 1.0 solid | **.48** white | **.52** dark |
| Photo pills (compare/heart/price) | .70 / .66 | **.52** | **.58** |
| Tint gradient peak | white .42 | white **.16** | white **.07** |
| Caustic peak | white .34 | white **.20** | white **.13** |
| Backdrop filter | blur 30, sat 2.15 | blur **34**, sat **2.3**, brightness **1.10** | blur **34**, sat **2.1**, brightness **.84** |

Ambient colour behind the glass was strengthened (emerald/amber/rose/
blue radials, fixed attachment) so transparency reads everywhere, not
only over photos. Dark mode dims the backdrop (`brightness(.84)` —
smoked glass), light mode lifts it (`brightness(1.10)`); both help
text contrast while keeping shapes/colour visible through the shell.

In-flow cards are translucent **without** `backdrop-filter` on
purpose: a dozen blurred cards repainting on scroll is a stutter
source. The ambient gradient shows through them (transparent), the
floating layer (header/filter/search/modals/booking/tray/toast) keeps
real blur. Fields inside shells keep a small 14px blur.

## Contrast (computed, backdrop brightness applied)

Field text sits on two stacked translucent layers (shell + field), so
it stays AA even over a hypothetical pure black/white backdrop.
Shell-only text (headings, labels, nav) is AA over realistic worst
backdrops; over pure black/white it would fail — that backdrop never
occurs in-app (ambient page or blurred photos), and shell text also
carries a halo `text-shadow` (not counted below) as extra safety.
Small text on glass uses darker tokens: `--muted-glass` #2A2620 light
/ #F0E9DB dark.

| Case | Light ink | Light muted | Dark ink | Dark muted |
|---|---|---|---|---|
| Field over pure black / pure white | 6.60 | 5.89 | 7.78 | 7.02 |
| Shell over dark photo / bright photo | 5.48 | 4.89 | 5.06 | 4.56 |
| Shell over mid photo | 8.95 | 8.00 | 8.92 | 8.04 |
| Shell over page background | 16.54 | 14.78 | 16.93 | 15.26 |
| Strong glass over dark / bright photo | 7.71 | 6.89 | 7.11 | 6.41 |
| Card over tinted page (emerald/amber/rose) | ≥13.86 | ≥5.71* | ≥13.08 | ≥6.05* |

\* card muted = regular `--muted` token. Photo pills: light ink 5.71
over a dark photo; dark ink 5.94 over a bright photo; dark favourited
heart #FF8FA3 ≈ 2.99:1 against its pill (icon, ~3:1 non-text target)
plus a drop shadow. Placeholders use `--muted-glass` at full opacity
(was washed out).

Fallbacks unchanged in spirit: no `backdrop-filter` support →
near-opaque strong glass / opaque cards; `prefers-reduced-transparency`
→ fully opaque surfaces, plain background, no ambient orbs.

## Perceived motion

- **Anchor nav** glides: CSS `scroll-behavior:smooth` +
  `scroll-margin-top` (header + 14px) on sections, plus a JS handler
  (`scrollIntoView({behavior:'smooth'})`, hash via `pushState`) so it
  cannot jump; recently-viewed / section heads clear the sticky header.
- **Theme swap** cross-fades 480ms via View Transitions API where
  supported, a brief `theme-animating` transition class elsewhere;
  instant under reduced motion.
- **Hover** is unmistakable: card lift −14px + scale 1.012, image zoom
  1.13, deeper shadow; city/recent/pkg/step lifts raised to −7…−9px.
- **Cursor light** stronger (white .36 core) and now also tracks on
  header, modal, profile head and toast (JS selector widened).
- **Entrances** have visible duration: modal 640ms spring, profile
  sheet WAAPI 560ms from opacity 0 (was 320ms from .55), compare tray
  700ms in / 300ms out, toast 640ms, heart pop 640ms + burst 760ms.
- **Reveal** triggers earlier and reliably: threshold .05,
  `rootMargin` +8% bottom (starts before fully entering), 900ms
  transition; stagger delay cleared after 1100ms so hover stays snappy.

All motion remains transform/opacity; reduced-motion and hover:none
paths preserved.

## Live-QA bug fixes

1. **HIGH — sticky CTA overlap:** `#bkSubmit` is back in normal flow
   with reserved padding; it can never cover Venue/name/breakdown.
   Trade-off: on short viewports the CTA is below the fold inside the
   sheet (scroll to it) instead of floating over the form.
2. **MEDIUM — hero search truncation at 1278px:** copy column widened
   (1.45fr/.75fr ≤1400px, collage rows 260/170), field minimums sized
   to real text (196/118/112/156 + submit ≈112 + gaps ≈34 ≈ 728px
   needed vs ≈758px copy column at 1278px). Full placeholder,
   "All 9 cities", "All events" and date-with-year fit; two-row reflow
   retained ≤1240px, stacked ≤1080px/480px.
3. **MEDIUM — card misalignment:** card is a flex column; meta row
   fixed 45px, tag row fixed 64px (two rows reserved), footer pinned
   with `margin-top:auto` — buttons share one baseline per row.
4. **LOW — recently-viewed cut-off:** thin visible scrollbar, right
   edge fade mask, end padding + snap padding so the last card
   scrolls fully into view.
5. **LOW — filter placeholder washed out:** `--muted-glass`, full
   opacity, weight 550 (all placeholders).
6. **LOW — dark-mode favourited heart white:** now #FF8FA3 filled
   (light stays Pinterest red #E60023), with drop shadow.
7. **LOW — footer version:** V4 → V4.5 (also package/server/start.bat/
   README/test assertion → 4.5.0).
8. **LOW — profile info tiles unequal:** `align-items:stretch` +
   `grid-auto-rows:1fr`, tiles full height.

## Verification

- `npm test`: see release report (472 assertions expected, version
  assertion updated to 4.5.0).
- CSS audited at 390/768/1024/1278, light + dark (breakpoint rules in
  §28; hero search math above for 1278).
- Grep audits: no Royal/cameraman/TODO/demo passwords/secrets.
- Live temp server: `/api/health` 4.5.0, `/` 200, `/.env` 404.

## Limitations (honest)

- No live-browser visual QA in this pass — transparency strength,
  hero-search fit, card baselines and motion perception are
  CSS/computed-audited; parent should live-check in Abhinavvv's Chrome
  (light+dark, desktop+mobile) after Pull/run.
- Shell-only text over a pure black (light) / pure white (dark)
  backdrop would miss AA; in-app backdrops are ambient/photos and
  pass, plus halo. If a future design puts glass over near-black
  imagery in light mode, raise shell alpha there.
- In-flow cards have no backdrop blur (performance); they are
  translucent over the ambient gradient, not frosted over content
  scrolling beneath them (nothing scrolls beneath in-flow cards).
- Refraction remains simulated (speculars/tint/saturation), not
  optical SVG displacement. Photos still load from Unsplash CDN.
