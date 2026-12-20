# CaptureMoments — Demo Script (tomorrow)

Your exact click path, minute by minute, with simple English lines you can
say as-is. Total: **about 6–7 minutes**. Practise once tonight, start to
finish, without stopping.

> **Honest line if asked "Is it live on AWS?"**
> *"Not yet, sir/madam. It is running on my laptop tonight. Our college
> AWS account comes on Monday, 21st December. The AWS design is ready —
> S3 and CloudFront for the frontend, EC2 for the backend, RDS for the
> database, SNS and Lambda for notifications. I will deploy it then."*

---

## Before the demo (tonight, 10 minutes)

1. Unzip the **V4.1** folder on your Desktop. Double-click **`start.bat`**.
   Browser opens **http://localhost:3000**. ✔
2. **Register YOUR account first** (Account → Register). First account =
   **Admin**. Use your own email + a password only you know
   (**8+ characters** — shorter/common passwords are rejected).
3. Sign out. Register a second **demo customer** account (e.g. your name
   + "customer") — you will book as the customer and assign as admin.
   Write both passwords in your notebook, not in chat/screenshots.
4. Do one full practice booking (below) so tomorrow is muscle memory.
   Keep it to **1–2 days**: bookings are capped at 7 days by the server.
5. Run `npm test` once in the folder — it should pass all assertions.
6. Charge the laptop, keep the charger in your bag. Close extra tabs.
   Keep this file open in a tab or printed.

⚠️ If you reset the app (delete `data/db.json`), you must register the
admin account again first. Don't reset on demo morning unless you redo
steps 2–3.

---

## The demo — click by click

### Minute 0–1 · Opening + home page
**Click:** nothing yet. Show the home page. Scroll slowly once.

**Say:** *"Good morning. My project is CaptureMoments — an AWS-powered
photographer booking system. We have 12 photographers, in 9 Indian
cities — Tirupati, Hyderabad, Bengaluru, Chennai, Mumbai, Jaipur,
Udaipur, Kochi and Goa — for 10 event types, from weddings to college
fests. The main idea is trust: the customer pays zero rupees first."*

**Click:** the **dark mode** toggle (top bar). Then back to light.
**Say:** *"Dark mode is also supported."*

### Minute 1–2 · Search, filter, compare
**Click:** **Photographers** → set **City = Tirupati** (or Hyderabad) →
set **Event = Wedding** → sort **Highest rated**.
**Say:** *"Customers can filter by city, event and budget, and sort by
rating or price."*

**Click:** **Compare** on two photographers (up to 3) → **Compare now**.
**Say:** *"They can compare two photographers side by side before
deciding."* Close the compare view.

### Minute 2–3 · Photographer profile + calendar
**Click:** open one photographer profile. Scroll: bio → packages
(Basic/Standard/Premium) → portfolio → reviews → **availability
calendar**.
**Say:** *"Each profile shows packages, portfolio, verified reviews, and
a calendar of already-booked dates, so there is no double-booking."*

### Minute 3–4 · Book as customer → Waiting List, ₹0
**Click:** **Sign in** as the demo customer → on the profile, choose
**Basic** package → event **Wedding** → a date **tomorrow or later**
(same-day is blocked) → venue → submit the booking.
**Say:** *"Now I book as a customer. See the status — Waiting List. And
the amount due now is zero rupees. The customer risks nothing until a
real photographer is assigned."*
Point at the booking ID: *"Every booking gets an ID like CM-2026-1001,
and the customer can track it anytime."*

### Minute 4–5 · Admin assigns → Confirmed, 20% advance
**Click:** **Sign out** → **Sign in** as Admin → **Admin** dashboard.
Show the stats (waiting, confirmed, revenue, advance due).
**Say:** *"This is the admin dashboard — bookings, revenue, and advance
due. The new booking is waiting for assignment."*
**Click:** **Assign** the photographer to that booking.
**Say:** *"When I assign the photographer, the status becomes Confirmed.
Only now the 20 percent advance becomes due. The balance, 80 percent,
is paid before the event. A notification is also created — on AWS this
goes through SNS and Lambda as an email."*
**Click:** show the **Notification log** briefly.

### Minute 5–6 · Customer view, review rule, cancel rule
**Click:** **Sign out** → sign in as customer → **My Bookings**.
**Say:** *"The customer now sees Confirmed, with the full timeline."*
**Click:** open the photographer → **Write a review** (now allowed).
**Say:** *"Reviews open only after a confirmed booking — one review per
booking. So fake reviews are not possible."* (Submit a short review, or
just show the form.)
**Say (cancel rule, don't actually cancel your demo booking unless
asked):** *"Cancellation is allowed only after the photographer is
informed. The server checks this — it is not just a button."*

### Minute 6–7 · Architecture + closing
**Say:** *"Architecture: frontend on S3 with CloudFront, backend API on
EC2, database on RDS MySQL, notifications with SNS and Lambda, IAM for
access control, CloudWatch for monitoring, and a Billing Alarm for cost
control. Today it runs locally with a JSON database and a ready RDS
schema; deployment starts Monday when our college AWS account is
created. Thank you. I am ready for your questions."*

If time is short, cut Minute 1–2 compare and Minute 5–6 review submit.
Never cut: ₹0 waiting list → admin assign → 20% advance. That is the
project.

---

## If something fails (stay calm, use these)

| Problem | Fix (30 seconds) |
|---|---|
| Browser didn't open | Open Chrome yourself → type `localhost:3000` |
| "Port 3000 is busy" / page won't load | An old server is running. Close the old black `start.bat` window (or press `Ctrl+C` in it), then double-click `start.bat` again |
| Still busy | In the folder, open Command Prompt: `set PORT=3001` → `node server.js` → open `localhost:3001` |
| "Node.js is not installed" | Install Node 18+ from nodejs.org, then `start.bat` again. (Install tonight, not tomorrow!) |
| Forgot admin password | Stop server → rename `data/db.json` to `db-backup.json` → start again → register admin first, then customer. ⚠️ Old bookings are in the backup file |
| Photos don't load (no internet) | Say: *"Photos come from the internet; on AWS they will be in S3 with CloudFront."* Continue — booking flow still works |
| Page looks old/stale | Hard refresh: `Ctrl+Shift+R` |
| Names look unfamiliar + "Demo mode" toast | The frontend could not reach the backend and is showing sample fallback data — do **not** demo that as the real catalogue. Restart `start.bat` from the V4.1 folder (see `TROUBLESHOOTING.md` §1/§7) |
| Everything fails | Open `README.md` + `db/schema.sql`, explain architecture from `VIVA-QA.md`. A clear explanation still earns marks |

**Golden rule:** never say "it was working at home" and stop. Say what
the problem is, apply the fix above, keep talking about the design while
it loads. Full fixes: **`TROUBLESHOOTING.md`**.

**Do not promise on stage:** marking a booking "completed", rescheduling,
blocked/leave dates and change-password exist in the **API** but have no
UI buttons yet — mention them as backend features only if asked. The
invoice/receipt view in My Bookings *is* in the UI and is safe to show.
