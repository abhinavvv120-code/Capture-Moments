# CaptureMoments V5 — complete rebuild

Abhinavvv asked to change the build completely: animations like the
halvo reference video, aesthetics from his three reference photos, and
an Apple-like product — smooth, minimal, productive, less distracting,
creative, easy to understand, standing out, performing better.

## What was rebuilt (not patched)

- **HTML from scratch, simplified**: removed marquee, curated trio,
  hero collage + card, side labels, footer clutter, 2 of 5 hero stats.
  One headline, one search, one photo ribbon, then the roster.
- **CSS from scratch, one clean layer** (V4.7 had 3,063 lines / 165 KB
  of stacked patch sections; V5 is a single organised system).
- **JS motion rewritten**: one rAF scroll-story loop; magnetic CTAs
  removed (distraction), pointer light kept subtle on glass only.
- **Backend/API/data unchanged** from the proven V4.7 build — same
  contract, same tests, version bumped to 5.0.0.

## Reference mapping (style only, no branding/assets copied)

- **STILL/FRAME** → warm off-white canvas, huge serif headline with
  italic + red full stop, tiny letter-spaced labels, hairlines, space.
- **GAZU** → giant outlined MOMENTS wordmark behind the hero, black
  event strip, minimal nav, pill CTAs.
- **Capture Your Story** → warm minimal, serif + photography first,
  editorial cards with aligned baselines.
- **halvo video** → scroll-driven photo arc: 7 photos sweep diagonally
  through the hero as you scroll, rotating/lifting like a ribbon while
  the wordmark drifts opposite and copy eases away. Transform/opacity
  only, rAF-throttled, stops past the hero, off for reduced-motion.
- **Apple** → one clear thing per section, few words, obvious actions,
  transparent Liquid Glass only on the floating layer (nav, search,
  filter, modals, booking card, tray, toast; alpha .38 light / .44
  dark, blur 28px saturate 1.9, specular rims), spring motion,
  performance as a feature.

## Performance budget

- Zero dependencies, no frameworks/libraries, no build step.
- CSS and HTML roughly one-third / five-sixths of V4.7 size (exact
  bytes in the delivery report).
- Images lazy with width/height (no layout shift), one eager hero image.
- backdrop-filter only on floating glass, never on scrolling cards.
- Animations transform/opacity only; no layout thrash; 60fps target.

## Accessibility

- Contrast computed: ink/cream 16.45:1, muted/cream 8.58:1,
  emerald/cream 7.18:1 — WCAG AA+; dark theme equally checked in CSS.
- Keyboard/focus trap, focus-visible rings, 44px targets, reduced
  motion and reduced transparency fully honoured.

## Rejected

True WebGL/3D card pile (jank + complexity), masonry (breaks aligned
scanning/keyboard order), full B&W photos (colour is the product),
glass on content cards (distracting + repaint cost), decorative
marquee/trio/collage clutter (less distracting was the brief).
