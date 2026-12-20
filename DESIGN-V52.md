# CaptureMoments V5.2 — fluid motion, popping animation, looks

Request: "even better in looks, animations and fluid moments, I want
120fps, with fluid scrolling, popping animations."

## Honest frame-rate note
A web page cannot exceed the display refresh rate: 60Hz screens cap
at 60fps, 90/120Hz screens at 90/120fps. V5.2 therefore removes the
work that caused dropped frames, so motion can hold the display cap
instead of stuttering below it. No fps number is claimed without a
live device measurement.

## What was causing jank (found in V5.1)
1. `backdrop-filter` on every card pill, chip and favourite button —
   dozens of blurred surfaces repainting while scrolling.
2. Layout reads (`offsetHeight`, `getBoundingClientRect`) inside the
   scroll/pointer handlers, every frame.
3. Permanent `will-change` on hero copy, arc track and figures.
4. V5.1 `transform:none !important` froze hero drift entirely.
5. Admin chart bars animated `width` (layout) instead of transform.

## Fixes
- Backdrop blur only on the floating layer (header, hero search,
  filter bar, modals, booking card, compare drawer, toast, menus).
  Card pills/chips keep translucent tint + specular gradient.
- Cached hero geometry (resize only); single rAF loop; passive
  listeners; loop stops when settled or past the hero.
- `will-change` only while fluid layers are actually moving
  (`.fluid-live`, removed on idle) and on hover.
- `contain: layout style` on cards/tiles/grids (no paint
  containment, so shadows are never clipped).
- Chart bars animate `transform: scaleX`.
- Images already `decoding="async"` with dimensions; one eager hero.

## Popping animation system
Spring tokens: `--pop` (overshoot settle), `--pop-soft`, `--glide`.
Hero headline/search/chips/arc pop in staggered; reveals rise +
scale with overshoot, staggered per batch (`--i`, 70ms steps) and
trigger early (25% root margin) so nothing pops in blank. Cards,
tiles, buttons and chips spring on hover and compress on press.
Modals, compare drawer, toast, menus and lightbox pop with
overshoot. Favourite heart pops with rotation + burst ring.
Primary CTA has a transform-only sheen sweep.

## Fluid scrolling
No scroll-jacking: page scroll is native and untouched. Decorative
layers (photo arc, wordmark, hero copy) ease toward the real scroll
position with lerp inertia, so they glide like liquid while content
stays exactly under the user's finger/wheel. Sticky glass header
and filter bar sit on compositor layers to avoid jitter. Anchor
glide and theme cross-fade retained from V5.1.

## Looks
Editorial/Apple minimal retained: occasions first, visible hero,
big title, single-row header, no clipping. Ambient colour orb
drifts slowly behind the glass (transform only). Cursor-follow
specular light retained on glass and cards. Rounded capsule
controls, colour palette unchanged (contrast already AA).

## Accessibility
`prefers-reduced-motion`: all animation/transition off, everything
rests visible. `prefers-reduced-transparency`: solid surfaces.
Hover lift disabled on touch (`hover:none`).
