# DESIGN-V46 — Editorial reference redesign

Abhinavvv sent three reference images and one video (20 Dec 2026) and said
"take these as a reference". Style reference only: no reference branding,
names, copy or images were copied. All V4.5 features, backend, transparent
Liquid Glass and tests are retained; this is a visual-language layer (§29 in
`styles.css`) plus small HTML/JS additions.

## What was taken from each reference

### 1. "STILL / FRAME" art photography gallery (image)
- Warm off-white canvas (`#F4F0E8`), ink-black text, generous whitespace.
- Huge elegant serif headline with one restrained deep-red full stop
  ("A different way to *remember*.") — the red is used only as a dot/accent.
- Tiny letter-spaced uppercase labels (eyebrows, field labels, card meta,
  footer heads), thin hairline rules above sections and hero stats.
- Editorial trio idea → the event strip's Weddings / Engagements / Portraits
  (+ Corporate) with quiet sub-labels.

### 2. "GAZU" fashion store (image)
- Giant wordmark moment: oversized outlined "MOMENTS" type behind the hero,
  drifting gently on scroll (transform only).
- Black band + black pill CTAs: the event strip is an ink-black editorial
  band; primary buttons are ink-black uppercase pills (emerald remains the
  accent for focus/links/success, so the palette stays one-accent).
- Minimal uppercase nav, product-grid restraint with heart controls kept.

### 3. "Capture Your Story" photographer portfolio (image)
- Cream canvas, serif headline left / large photography right (existing hero
  grid re-voiced), small black CTA, calm photo grid below.
- Cards: image-first, serif name, small uppercase city/rating meta, hairline
  tag chips, sharper 6px editorial corners instead of soft 26px radii.

### 4. "halvo" site (video)
- Serif + italic headline treatment (italic accent word in the hero).
- Scroll-driven photo ribbon: a five-photo arc under the hero that drifts
  horizontally as you scroll while the wordmark parallaxes the other way —
  rAF-throttled, transform-only, disabled under `prefers-reduced-motion`,
  and it stops past 1.6 viewport heights so it never costs frames later.
- Section headlines reveal with a clip-rise (existing reveal system,
  deepened); smooth anchor glide from V4.5 kept.

## What was rejected, and why
- **Full B&W photography** (STILL/GAZU): CaptureMoments sells Indian
  celebrations; colour is the product. Photos are only slightly desaturated
  (`.82–.9`) for editorial calm.
- **True 3D card pile / WebGL ribbon** (halvo): heavy, jank-prone on a
  student laptop, and it would fight the booking task. The 2D arc gives the
  same perceived motion at 60fps with zero layout work.
- **Masonry / asymmetric card grid**: breaks aligned baselines (a V4.5 QA
  fix) and keyboard scanning; editorial rhythm instead.
- **Dropping glass**: Abhinavvv explicitly demanded transparent glass in
  V4.5. Header, filter bar, hero search, modals, booking card, compare
  tray, toasts and collage card keep V4.5 transparent glass (α .42 light /
  .48 dark), re-tinted cream; ambient colour behind it is calmed to a
  whisper so the editorial canvas leads.
- **Serif body text**: body stays Inter for booking-form legibility; serif
  (Fraunces, Georgia fallback) is display-only. Offline, Georgia carries it.

## Typography
Fraunces (display, italic accents) + Inter (body) via Google Fonts, with
Georgia/serif fallbacks. CSP already allows fonts.googleapis.com/gstatic.

## Contrast (computed)
Ink `#171512` on cream `#F4F0E8` 16.0:1 · muted `#5C554B` on cream 6.5:1 ·
emerald `#0E5F4A` on cream 6.7:1 · cream on ink strip 16.0:1 · strip
sub-label `#C9BB9E` on ink 9.6:1 · dark ink `#F2ECE1` on charcoal
`#16130F` 15.8:1. All WCAG AA+. Glass-shell text keeps V4.5 tokens/halo.

## Responsive
Audited in CSS at 1278 / 1024 / 768 / 390, light + dark: event strip
4 → 2 → 1 columns, arc figures shrink then peek-scroll on phones, wordmark
scales with viewport, hero title fluid. No new backdrop-filter surfaces
(glass count unchanged from V4.5) — no new stutter sources.
