# CaptureMoments V4.3 — Stronger Liquid Glass + live-QA bug fixes

Abhinavvv chose "Stronger Liquid Glass + bugs fix" after parent live-checked
V4.2 in his Chrome. Verdict then: real frosted glass (sticky header/filter,
collage overlay, photo pills, profile sheet; stronger in dark), but light-mode
opacity was so high and surfaces so flat that it read *subtle*, not macOS
Liquid Glass. V4.3 is a design-layer pass only; V4.1/V4.2 features and flows
are unchanged. Implementation: §26 layer at the end of `public/css/styles.css`
plus one placeholder shortening in `public/index.html`.

## Liquid Glass strengthening

- **Lower opacity:** light glass `rgba(252,250,246,.78)` → `.64`
  (strong/modal-small `.92` → `.82`); dark glass `.78` → `.68`
  (strong `.92` → `.86`). Blurred colour now clearly shows through the
  header, filter bar, hero search, modals, booking card, compare tray,
  toasts and collage card.
- **More blur/saturation:** `blur(22px) saturate(1.8)` →
  `blur(30px) saturate(2.15) brightness(1.06)`.
- **Specular edges:** multi-inset highlight — bright top edge, left light,
  bottom shade, soft inner top glow — plus a stronger hairline border and
  the existing layered shadows.
- **Content-adaptive tint (simulated):** a 135° gradient overlay
  (white sheen → transparent → emerald tint → amber tint) on every glass
  surface, so the glass picks up colour directionally like Liquid Glass.
- **Colour behind the glass:** body/hero background gradients strengthened
  (emerald, amber, rose radials) so the header and hero search read as glass
  at the top of the page, not only while scrolling over photo cards.
- **Inner control layers:** nav pill, icon buttons, hero-search fields,
  filter controls, booking inputs, chips and ghost buttons are translucent
  layers *inside* the glass shell (52–88% surface), each with its own blur
  and specular highlight. Photo pills (Compare/heart/price) dropped to
  70% opacity with 18px blur.
- **Dark mode:** smoked glass kept and deepened; the toast is glass now
  (see bug 6).

### Refraction decision

True SVG-displacement refraction (`feDisplacementMap` in `backdrop-filter`)
was **rejected**: support is Chromium-only, it forces expensive repaints on
large sticky surfaces (header/filter), and it breaks unpredictably with
scrolling content. Lensing is simulated instead with the specular insets,
gradient tint, saturation/brightness lift and layered shadows — same visual
language, no performance cliff, identical in every browser.

### Contrast (computed, WCAG 2.2 AA = 4.5:1 text)

Worst case assumed: pure black behind light glass, pure white behind dark
glass (blurred photos never average to either, so this is conservative).

| Surface | Text | Ratio |
|---|---|---|
| Light glass (.64) over black | ink `#1D1D1F` | 6.44:1 |
| Light glass (.64) over black | glass-muted `#35302A` | 5.00:1 |
| Light glass (.64) over black | glass-accent `#063F30` | 4.56:1 |
| Dark glass (.68) over white | ink `#F5F5F7` | 5.48:1 |
| Dark glass (.68) over white | glass-muted `#E8E2D6` | 4.62:1 |
| Inner field (88% white in glass) | ink | ≥15:1 |

Small text that sits directly on glass (field labels, booking sub/trust,
compare subtext, collage subtext, profile meta, toast) uses the new
`--muted-glass` / `--accent-glass` tokens instead of `--muted` / `--accent`.
Fallbacks retained: `@supports not (backdrop-filter)` → near-opaque
`--glass-strong` with tint removed; `prefers-reduced-transparency` → opaque
`--surface`, no blur, plain background; `prefers-reduced-motion` unchanged.

## Live-QA bug fixes

1. **"Bengaluru" clipped to "Bengalur"** — collage captions are now
   width-capped (`max-width:calc(100% - 24px)`), wrap inside their tile,
   and sit in a pill; the tag no longer pushes the city name out.
2. **Hero search truncation** — page max 1280→1320px, hero copy column
   widened (1.22fr/0.78fr), search fields get explicit minimums
   (178/122/116/152px) so "All 9 cities", "All events", the full date
   including year, and the placeholder fit at 1278px. Placeholder shortened
   to "Name, city or language…". Below 1240px the search reflows to two
   rows (query + button, then city/event/date) instead of clipping.
3. **Hyderabad label washed out on sun flare** — caption pill is now a
   dark glass scrim (`rgba(20,16,12,.46)` + blur + border + text shadow),
   and the main tile gets a top gradient scrim behind its caption.
4. **Sticky header + filter ate the top third** — header 72→64px, filter
   bar padding 14→8px, controls 48→44px (still ≥44px touch targets),
   sticky offset tightened. Combined sticky height ≈132px (was ≈160px+),
   so card Compare/heart/price controls stay visible while scrolling.
5. **Profile sheet** — booking card compacted (padding, label/input
   rhythm, step indicator, price breakdown) and the **Request booking CTA
   sticks to the sheet's bottom edge**, so it is always visible without
   scrolling the card; layout right padding + `scrollbar-gutter:stable`
   keep the booking card clear of the scrollbar; fact cards use
   `align-items:start` with weighted columns, so Based in / Languages /
   Equipment / Responds no longer stretch into tall empty boxes.
6. **Mode toast** — opaque cream pill (especially jarring in dark mode)
   replaced with glass (`--glass-strong` + tint) in both themes, and the
   stack moved from bottom-centre to **bottom-right** so it stops covering
   centred content (full-width inset on small phones; still lifts above
   the compare drawer when that is open).

## Verification

- `npm test`: see release report (version assertion updated to 4.3.0).
- Grep audits clean: no Royal / demo passwords / secrets / TODO.
- Temp server: `/api/health` → 4.3.0, `/` → 200, `/.env` → 404.
- CSS audited at 390 / 768 / 1024 / 1278, light + dark tokens,
  reduced-motion / reduced-transparency / forced-colors blocks retained.
- No live-browser visual QA in this pass — parent should live-check in
  Abhinavvv's Chrome (glass strength light vs dark, hero search fit,
  collage labels, sticky heights, profile CTA, toast position).
