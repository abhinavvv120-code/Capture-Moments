# CaptureMoments — Troubleshooting

Simple fixes for the problems that actually happen on demo day and during
development. Work top to bottom: **stop the server first** (`Ctrl+C` in the
black `start.bat` window) before changing files, then start it again.

> Golden rules
> - The **first account registered is the Admin**. Register yours first,
>   with a password of **8+ characters** that only you know.
> - **Never commit** `data/`, `.env`, or any `jwt-secret*` file. Never paste
>   a password or secret into chat, GitHub, or a screenshot.
> - Your accounts and bookings live in **`data/db.json`**. Back it up before
>   experimenting; deleting it resets the app completely.

---

## 1. "Port 3000 is busy" / page won't load / old version shows

**Cause:** an old server is still running — usually an old `start.bat`
window from an older folder (V3/V4) that was never closed. The browser is
talking to that old server, so the page looks old or your new bookings
"disappear" (they are in the other folder's `data/db.json`).

**Fix, in order:**

1. Close **every** black `start.bat` / Command Prompt window that says
   CaptureMoments. If one is stuck, click it and press `Ctrl+C`, then `Y`
   if Windows asks.
2. Double-click `start.bat` **in this V4.1 folder** again.
3. Hard-refresh the browser: `Ctrl+Shift+R`.

**Still busy?** Something else is using port 3000. Start on another port —
open Command Prompt in this folder and run:

```bat
set PORT=3001
node server.js
```

Then open **http://localhost:3001**. (The `set PORT=` line only affects
that Command Prompt window.)

**Check which server is answering:** open http://localhost:3000/api/health
— it should say `"service":"CaptureMoments"`. If the page does not load at
all, no server is running: start `start.bat` again and watch the black
window for errors instead of closing it.

## 2. Browser didn't open by itself

Open Chrome/Edge yourself and type **localhost:3000**. `start.bat` waits
about 2 seconds before opening the browser; if you closed that tab, the
server is still running in the black window — just open the address again.

## 3. "Node.js is not installed" / Node is too old

CaptureMoments needs **Node.js 18 or newer** (nothing else — no
`npm install`, ever).

1. Install the LTS version from https://nodejs.org (accept the defaults).
2. Close and reopen the Command Prompt / `start.bat` so Windows picks up
   the new PATH.
3. Check with `node --version` — it must print `v18` or higher.
4. Double-click `start.bat` again.

Install Node **the night before** the demo, not on demo morning.

## 4. I forgot the Admin password / someone else registered first

There is no "forgot password" email in the local build, and the first
account is permanently the Admin. Your options, safest first:

**If you are still signed in as Admin** (browser session alive): use the
change-password API — it verifies your current password, so this only
helps if you remember the current one. It signs out every other session.

**If you are locked out** — reset the local database:

1. Stop the server (`Ctrl+C`).
2. In this folder, rename `data\db.json` to `data\db-backup.json`
   (keep it — your old bookings/accounts are inside; do not delete it yet).
3. Start `start.bat` again.
4. **Immediately register your own account first** — it becomes the new
   Admin (password 8+ characters, written in your notebook, not in chat).
5. Register the demo customer second, and redo the practice booking.

⚠️ The reset app starts empty: old bookings stay only in the backup file.
If the backup matters, ask for help merging it back instead of deleting
anything. Never edit `db.json` by hand while the server is running.

## 5. A secret appeared in a screenshot / commit / chat (`jwt-secret`, `.env`, password)

Deleting the message or the file is **not** enough — assume it is copied.
Rotate (change) it:

- **JWT/token secret:** stop the server, set a **new** long random
  `JWT_SECRET` (32+ characters) in the environment, restart. Everyone is
  signed out and signs in again; accounts and bookings are untouched.
  Locally you can also simply leave `JWT_SECRET` unset — the server then
  generates a random secret on every boot, and restarting rotates it.
  Never save a real secret in a file named `jwt-secret*` inside the
  project; `.gitignore` blocks those names, but do not force-add them.
- **Admin/customer password:** change it (change-password API while signed
  in, or the reset in §4 if locked out). Old sessions are revoked when the
  password changes.
- **AWS keys/passwords:** deactivate/delete the exposed key in IAM and
  create a new one; change the RDS password in Secrets Manager. Tell your
  trainer the same day.
- **Already committed to GitHub?** Rotate first, then remove it from the
  repo. Making the repo private afterwards does not un-leak it.

## 6. `git pull` conflict / Pull fails in GitHub Desktop

**Cause:** the same file was edited in two places (for example, you edited
on the laptop and a newer version was pushed from elsewhere).

1. Do **not** force-push `main`, and do not delete the folder.
2. In GitHub Desktop, read which files conflict. For code/docs, keep the
   newer correct version of each file; if you are unsure, stop and ask
   before choosing.
3. Never resolve a conflict by committing `data/`, `.env`, or
   `jwt-secret*` — those must never enter git. If GitHub Desktop shows
   them as changed files, they should be ignored; if they appear, check
   that `.gitignore` is still present and ask before committing.
4. After resolving, run `npm test` and start the app once before the demo.

If Pull says your local changes would be overwritten, commit or stash your
local edits first — do not discard work you have not backed up.

## 7. Photos don't load (offline / college Wi-Fi blocks Unsplash)

Photographer photos are Unsplash URLs, so they need internet. The booking
flow itself is fully local and keeps working offline.

- **In the demo, say:** *"Photos come from the internet today; on AWS they
  will be our own files in S3 served through CloudFront."* Then continue —
  search, booking, assignment and reviews all still work.
- Layout should not jump around while images fail; if a card looks empty,
  the name, price and rating are still there and clickable.
- Google Fonts also needs internet; offline, the site falls back to system
  fonts and stays readable.
- ⚠️ Different warning sign: if photographer **names look unfamiliar**
  (not the 12 in the README) and a toast says "Demo mode", the frontend
  could not reach the backend at all. That is §1 — an old/stopped server —
  not an image problem. Restart `start.bat` from this folder; do not demo
  the fallback sample data as if it were the real catalogue.

## 8. `data/db.json` is corrupt / app starts empty unexpectedly

The server protects itself: if `db.json` is not valid JSON, it renames it
to `db.json.corrupt-<timestamp>` (kept for inspection), starts with a
fresh database, and logs a `db_corrupt_reset` error in the black window.
The next account registered becomes Admin again — so register yours first
(§4) before showing anyone.

- A `.corrupt-*` file appearing means something damaged the database
  (hand-editing, a crash during a manual copy, syncing the folder while
  the server ran). Keep the corrupt file until you are sure nothing in it
  is needed; it is git-ignored and must not be committed.
- Partial/hand-edited files are tolerated: invalid rows are dropped and
  the booking sequence is repaired so IDs never repeat.
- **Prevention:** stop the server before copying the folder; back up
  `data/db.json` before experiments; never run two servers against the
  same `data/` folder at once (the JSON store is single-instance by
  design — RDS MySQL is the multi-instance answer on AWS).

## 9. Booking or login errors that are actually rules

These messages mean the server is protecting the product rules, not that
the app is broken:

| Message / status | Meaning |
|---|---|
| "Event date must be tomorrow or later" (400) | Same-day and past bookings are blocked; pick tomorrow onwards (India time). Bookings also cannot start more than 2 years ahead, and last at most **7 days**. |
| "already booked on those dates" (409) | That photographer is booked, pre-booked, or blocked on an overlapping date. Pick another date/photographer, or check the availability calendar. |
| "confirm the photographer has been informed" (400) | Cancellation (and rescheduling a confirmed booking) requires ticking the informed confirmation first. |
| "Reviews open after your booking … is confirmed" (403) | Reviews need a confirmed/completed booking with that photographer, one review per booking. |
| "Too many attempts" (429) | Auth rate limit (default 30 attempts per 10 minutes per IP+email). Wait a few minutes; check the password instead of retrying fast. |
| "Password must be at least 8 characters" (400) | Registration/change-password policy; very common passwords and your email name are also rejected. |
| Signed out after a restart | Normal locally when `JWT_SECRET` is unset (random per boot). Sign in again; your bookings are safe. |

## 10. Before the demo — 2-minute health check

1. `start.bat` from **this** folder → http://localhost:3000 loads, names
   match the README's 12 photographers.
2. Admin account exists (yours), demo customer exists, both passwords in
   your notebook.
3. One practice booking done end to end: waiting list ₹0 → admin assigns
   → 20% advance due.
4. `npm test` passes in this folder.
5. Charger in the bag; this file and `DEMO-SCRIPT.md` open or printed.

Still stuck? Note the exact error text and what the black window printed,
then ask — do not delete `data/` or force-push while guessing.
