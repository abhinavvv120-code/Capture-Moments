# Duplicate photographer photos — fix note (22 Dec 2026)

## Problem

In "The people behind the frame", Arjun Nair, Kabir Khan and
Kavya Srinivasan were showing the same card photo on the laptop copy.
Other duplicate groups on that old copy: Ishita Menon / Meera Nair /
Tara Fernandes, Ananya Rao / Rohan Desai / Vivaan Kapoor, and
Diya Shah / Sahana Iyer. Only 5 different card photos showed across
the 12 photographers.

Cause: the laptop was running an old copy whose photo files were
copies of each other (52 different photos out of 106). The card photo
is each photographer's `public/photos/<photographer-id>/01.jpg`, as
listed in `data/photos.json`.

## Fix

All photos were checked and replaced with different ones:
114 photos total (12 photographer cards, 96 portfolio photos, hero
and occasion photos), 0 duplicates, 0 missing.

Expected card photos after the fix:

- Arjun Nair — wedding table / flowers / glasses
- Kabir Khan — couple kissing, confetti falling
- Kavya Srinivasan — portrait of a woman, blonde hair

All 12 photographer cards show 12 different photos.

## Apply on a laptop

The `.jpg` files travel in `CaptureMoments-Duplicate-Photos-Fix.zip`
(a GitHub pull of code alone does not replace photo files on a
machine running an old copy):

1. Stop the server (close the black `start.bat` window).
2. Open the CaptureMoments folder that contains `start.bat` and a
   `public` folder.
3. Extract the zip into that folder and choose
   "Replace the files in the destination" for everything.
4. Run `start.bat` again, open http://localhost:3000 and press
   Ctrl+Shift+R.

Accounts, bookings and `.env` are not touched.

## Verify

```text
node tools/check-photos.js
```

Reports missing or oversized portfolio photos. Then check
"The people behind the frame": 12 cards, 12 different photos.
