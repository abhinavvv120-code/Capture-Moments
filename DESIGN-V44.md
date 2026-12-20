# CaptureMoments V4.4 — Pinterest aesthetic, buttery motion, Liquid Glass light physics

Request (Abhinavvv, 20 Dec 2026): "more asthethic, more motion and animation,
more liquid glass effect, light physics, smooth & buttery animations take
reference from pintrest."

Implementation: a §27 layer appended to `public/css/styles.css` (2,141 → 2,342
lines) + ~31 lines of JS (pointer light, heart burst). No feature changes.

## Research summary

- **Pinterest visual language** — images are the interface: rounded image
  cards, minimal chrome, warm neutrals so photos carry colour, pill controls,
  hover dark-wash over pins, one saturated action colour (Save red `#E60023`)
  used for a single action, timed micro-interactions (0.1–0.5s) so a save
  *feels* saved. Sources: brands.nickharty.com/pinterest,
  webdesignhot.com/design.md/pinterest, quinnkesslerportfolio.me Pinterest Save
  microinteraction study.
- **Liquid Glass light behaviour** — glass reads as glass through specular rim
  highlights (brightest where light hits, usually top), refraction/lensing
  strongest at edges, caustics, and tint informed by surrounding content;
  glass belongs on the floating control layer, never stacked on content.
  Specular response should be dynamic (pointer/motion), not a static gradient.
  Sources: vectree.io Liquid Glass breakdown, charlesgrassi.dev recreating
  Liquid Glass, theplusaddons.com Liquid Glass CSS, Apple HIG materials.
- **Motion performance** — only `transform`/`opacity` composite cheaply;
  animating layout/paint properties or large `backdrop-filter` areas drops
  frames. `will-change` is a loan: permanent promotion of many cards wastes
  GPU memory. Springs (overshoot + settle) feel organic for interactive
  elements; entrances 300–600ms, micro-interactions 150–300ms.
  `prefers-reduced-motion` = replace displacement with ≤150ms fades, gate in
  CSS and JS. Sources: tareksec.dev 60fps deep dive,
  animationweb.app performance guide, pxbo.com CSS animation guide.

## Adopted

| Decision | Why |
|---|---|
| Pinterest hover wash + action lift on cards; image zoom 1.09 over 1.1s butter ease | Editorial, image-first; actions always visible (live-QA rule), wash adds depth |
| Save-red `#E60023` for favourited heart only + burst ring + pop | One saturated action, Pinterest-style; emerald stays primary CTA |
| Spring tokens (soft/snappy) + butter/glide eases; staggered reveals kept, deeper rise+scale | Buttery settle with slight overshoot, interruptible feel |
| Hero choreography: rise+scale settle, ambient emerald/amber orbs drifting behind glass | Colour + movement behind glass makes Liquid Glass visible at page top |
| Caustic gradient layer on glass + hover rim brightening | Simulated light pooling/refraction without SVG displacement cost |
| Cursor-follow specular (`--mx/--my`, rAF-throttled, fine-pointer only) | Dynamic specular response = real light physics cue |
| Press physics on buttons/chips/cards; compare-box morph; star hover fill | Every tap answers back within 120–380ms |
| Modal/drawer/toast/lightbox spring entrances | Sheets feel physical, not teleported |
| Search focus glow | Pinterest pill-search affordance, emerald light |

## Rejected / deferred

| Decision | Why |
|---|---|
| True masonry grid | Photographer cards carry structured data (price, rating, tags, CTA); variable heights break scanning alignment + keyboard order. Aligned grid with editorial rhythm (taller 4/3.4 imagery, 26px radii) instead |
| Lower glass opacity below .64/.68 | Worst-case contrast would fall under AA (light muted-glass 4.42:1 at .60). Light added via speculars/caustics/orbs instead |
| SVG `feDisplacementMap` refraction | Chromium-only via backdrop-filter, repaint cost on sticky surfaces (unchanged from V4.3 decision) |
| Magnetic hover / parallax scroll-jacking | Gimmick risk, hurts usability + performance on mid-range phones |
| Permanent `will-change` on cards | GPU memory; hover transform is already composited |
| Price count-up on cards | Prices must be readable instantly for comparison; counters already animate hero stats |

## Contrast (unchanged glass opacity, computed worst case)

Light glass (.64 over pure black): ink 6.44:1, muted-glass 5.00:1,
accent-glass 4.56:1. Dark glass (.68 over pure white): ink 5.49:1,
muted-glass 4.63:1. All WCAG AA. Caustic highlights are additive light
*above* the tint but below text in paint order (background-image layers),
so text contrast is not reduced.

## Performance discipline

- All new animation: `transform`/`opacity` only (orbs, reveals, hovers,
  entrances, burst). No width/height/top/left animation.
- `backdrop-filter` surface count unchanged from V4.3.
- Pointer light: single delegated listener, rAF-throttled, writes two CSS
  custom properties; disabled on touch / reduced-motion.
- `prefers-reduced-motion`: orbs, float, hover lifts/zooms, cursor light off;
  existing global duration kill-switch retained.
- `prefers-reduced-transparency`: caustic layer + orbs removed, opaque glass.
- `hover:none`: card lift/zoom/cursor-light off so touch doesn't stick.

## Breakpoints audited (CSS)

1278 / 1024 / 768 / 390, light + dark: orb size/opacity scales down, card
hover lift halves on tablet, button/chip hover-lift removed ≤480px, radii
22px on phones, hero search reflow from V4.3 untouched. No new fixed widths.

## Limitations

No live-browser visual QA in this pass — motion/light are CSS/JS-audited;
parent should live-check in Abhinavvv's Chrome (light+dark, desktop+mobile,
hover a card, favourite a photographer, open profile/lightbox). Refraction
is simulated (specular + caustic + tint), not optical displacement. Photos
still load from Unsplash CDN.
