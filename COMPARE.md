# CaptureMoments — honest comparison and final merge

Two builds of the same brief were compared: **ours (V5.2)** and the
**ChatGPT/Codex build (v1.0.0)**. This Final build takes the best of each.
No blind new version: one base, improved, then live-tested.

## Side by side

| Area | Ours (V5.2) | ChatGPT/Codex | Final takes |
|---|---|---|---|
| Structure | Single `server.js` (2,125 lines) + `seed.js`, one CSS, one JS | Clean modules: `server/` 11 files (991 lines), split CSS/JS, `tools/` | Ours (proven, tested) — Codex modularity noted for AWS phase |
| Packaging | Clean 22 files | 16 duplicate " - Copy" folders, nested copies in `server/` (1.6 MB) | Ours |
| Tests | 472 assertions, API E2E | 9 tests / 109 assertions, zero frontend tests | Ours, extended to 480 |
| Frontend size | CSS ~91 KB, JS ~165 KB | CSS 24 KB, JS 46 KB (leaner, denser code) | Ours (features/motion), size noted honestly |
| Design voice | Editorial serif, occasions-first | Stronger: "Hold on to the feeling.", numbered sections, FIG. captions, restraint | Codex voice on our layout |
| Photography | Real Unsplash occasion photos, focal crops | None — 96/96 photo files missing, gradient placeholders | Ours |
| Glass | Transparent Liquid Glass, speculars, cursor light | Matte frosted, mostly opaque | Ours |
| Motion | Fluid popping springs, scroll arc, parallax | Static, marquee only, reveal bug blanks grid on favourite/compare | Ours |
| Dark mode | Correct both themes | Hero illegible in dark | Ours |
| Data copy | Good bios, high prices (₹19k–68k) | Human local bios/reviews, realistic ₹7k–22k, 1.7×/2.6× packages | Codex data |
| Booking logic | Waiting list, ₹0, calendar, assign/cancel/reschedule/invoice | Same + **48-hour advance-missed sweep** releasing photographer | Both: sweep transplanted |
| Notifications | Simulated SNS log | Allowlisted 6 events incl. advance-missed, in-mutation | Ours + advance-missed/received events |
| Honesty copy | ₹0/waiting-list stated | Stronger: sample-data disclosure, ₹0 today everywhere | Codex copy |
| Auth/security | scrypt, JWT, revocation, rate limits, CSP | Equally strong; first-user-admin footgun both | Ours |

## What was transplanted from Codex
Editorial headline and voice, numbered sections (№ 01 Occasions →
№ 04 How it works), FIG. card captions, waiting-list/₹0 honesty copy,
sample-data disclosure in footer, city index with counts (already present,
kept), 12 human photographer profiles with local bios and 36 sample
reviews, realistic Basic prices ₹7,000–₹22,000 with Standard 1.7× /
Premium 2.6× packages (120/300/450 photos), language search (already
present, verified), and the 48-hour advance-missed logic: assignment sets
`advanceDueBy`, a lazy sweep releases the photographer back to the
waiting list with an `ADVANCE_MISSED` notification, and a simulated
"Record advance" action locks the date.

## What was kept from ours
Transparent Liquid Glass, fluid popping/spring motion and scroll arc,
real Indian occasion photography with focal crops and no hero/card/
portfolio repeats, availability calendar, full booking/admin/auth system,
correct dark mode, no grid-blank bug, dialog context preserved, and the
472-assertion test discipline (now 480).

## Known limitations (honest)
Photos are Unsplash CDN stock (internet needed), not licensed local
photographer work. Advance payment is simulated — no gateway. SNS is a
local log until the college AWS account exists. Sample photographers and
reviews are disclosed as sample data. Live visual QA in Abhinavvv's
Chrome is the next step before calling this perfect.
