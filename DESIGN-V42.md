# CaptureMoments V4.2 — macOS-level aesthetics

Abhinavvv asked for “macOS level aesthetics and size, colour, glass effect composition”. V4.2 is a design-system pass only; V4.1 features and flows are unchanged.

## Research basis
- Apple Liquid Glass / macOS Tahoe: glass is a floating navigation/control material above content, with hierarchy, harmony and consistency; regular glass prioritises legibility, clear glass only over rich media with dimming.
- Apple HIG materials/vibrancy: translucency must serve legibility; Reduce Transparency / Increase Contrast are built-in accessibility behaviours.
- WCAG 2.2 AA: 4.5:1 normal text, 3:1 large text/UI boundaries. Glass contrast varies with what scrolls beneath, so surfaces here use high-opacity tinted glass, not clear glass, for text-bearing controls.
- Sources consulted: Apple HIG materials guidance summaries and Liquid Glass references (developer.apple.com/design/human-interface-guidelines/materials), macOS Tahoe accessibility guidance on Reduce Transparency/Increase Contrast, WCAG 2.2 contrast criteria.

## Decisions adopted
1. **Glass only on the control layer** — header/nav, filter bar, hero search, suggestions/user menu, modals/sheets, booking card, compare tray, toasts, lightbox controls, collage caption card. Content cards (photographers, cities, steps, reviews) stay mostly opaque with layered shadows, so photography carries colour and text stays readable. This is the main difference from a cheap glassmorphism skin.
2. **Tinted regular glass, not clear glass** — light `rgba(252,250,246,.78)`, dark `rgba(28,26,24,.78)`, `blur(22px) saturate(1.8)`, 1px specular top highlight + hairline border, soft ambient shadow. Text tokens unchanged from V4.1 AA palette; muted/faint already ≥4.5:1 on base backgrounds, and glass opacity is high enough that scrolling content cannot drop body text below AA in normal use.
3. **Concentric radii** — capsules for controls/chips/buttons, 14–20px for fields/cards, 28–34px for sheets/modals/hero search; inner radius = outer − padding where nested.
4. **Size/composition** — 8pt spacing rhythm kept, page max widened slightly (1280px), header 72px, refined fluid type scale with tighter display tracking, card grid proportions and hero whitespace rebalanced, 44px minimum targets preserved.
5. **Colour** — warm neutral macOS-style greys harmonised with the existing emerald accent (one tint only, primary actions); dark mode uses lifted neutrals + mint accent, equally glassy.
6. **Motion** — spring-like cubic-bezier, subtle scale/translate press feedback, glass sheen on hover for primary/glass surfaces, modal/sheet rise with slight scale, compare drawer slide; all disabled under `prefers-reduced-motion`.
7. **Details** — macOS-style focus rings (accent ring + soft halo), segmented auth tabs, pill chips, hairline separators, thin scrollbars, accent selection colour, tabular numerals for prices.
8. **Fallbacks** — `@supports not (backdrop-filter)` → near-opaque surfaces; `prefers-reduced-transparency: reduce` → opaque surfaces, no blur; `forced-colors` rules from V4.1 retained.

## Rejected
- Glass on every card / clear glass over photos with body text (legibility + cheap look).
- Refraction/SVG displacement tricks (performance, browser inconsistency, not needed for premium feel).
- SF Pro font files (licensed for Apple platforms; Sora/Inter + system stack retained, `-apple-system` in stack so Apple devices render native-feeling).

## Verification
CSS audited at 390/768/1024/1278 breakpoints, light + dark tokens, reduced-motion/transparency/forced-colors blocks present. No live-browser visual QA in this pass — parent should live-check in Abhinavvv's Chrome after he runs V4.2.
