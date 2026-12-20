# Admin Access Guide (Up to 8 Members)

CaptureMoments supports up to **8 admin email addresses** in `ADMIN_EMAILS`, plus an optional primary `ADMIN_EMAIL`. Anyone who signs up with an email on that list automatically receives Admin access. If a member already registered earlier as a regular customer, they are automatically promoted to Admin the next time they log in.

No real member emails are included anywhere in this project. You add your team's emails yourself in your local `.env` file.

---

## Step 1: Create your `.env` file

1. In the project folder, copy `.env.example` and rename the copy to `.env`.
   - On Windows (Command Prompt): `copy .env.example .env`
   - On Mac / Linux: `cp .env.example .env`
2. Open `.env` in Notepad, VS Code, or any text editor.

---

## Step 2: Paste your admin emails

Find the `ADMIN_EMAILS` line in `.env`:

```env
ADMIN_EMAIL=
ADMIN_EMAILS=
```

Paste your team's emails on the `ADMIN_EMAILS` line, separated by commas (no quotes, no trailing spaces needed). Example format using placeholder addresses:

```env
ADMIN_EMAILS=member1@example.com,member2@example.com,member3@example.com,member4@example.com,member5@example.com,member6@example.com,member7@example.com,member8@example.com
```

Notes:
- You can enter fewer than 8 emails (for example, just 2 or 5).
- Up to **8** valid unique emails are accepted from `ADMIN_EMAILS`. Extra entries past 8 are ignored.
- You can also put a single primary admin in `ADMIN_EMAIL=` in addition to the 8 in `ADMIN_EMAILS=`.
- Email matching is case-insensitive (`Member1@Example.com` matches `member1@example.com`).
- Leave `.env` **out of GitHub and zip shares** — `.gitignore` already ignores it for you.

---

## Step 3: Restart the server

After saving `.env`, restart CaptureMoments so it reads the new list:

- Close the running terminal window (or press `Ctrl + C`).
- Run `start.bat` (Windows) or `npm start` again.

---

## Step 4: Have each member register (or log in)

1. Share your laptop's Wi-Fi URL (printed when the server starts) or your deployed site URL.
2. Each admin member opens the site, clicks **Sign in / Register**, and registers using the **exact email** you added to `.env` (choosing their own password).
3. **New accounts** are created as `ADMIN` immediately.
4. **Existing accounts** created earlier as `CUSTOMER` are promoted to `ADMIN` automatically the next time that person logs in.

> **Tip for your first demo:** Register your own admin accounts **before** sharing the link publicly with others. If `ADMIN_EMAIL` and `ADMIN_EMAILS` are both left completely blank, the very first person who registers becomes the Admin as a fallback.

---

## Step 5: Confirm admin access works

Once logged in as an admin member:

1. Check the top header — you should see an **Admin** button.
2. Click **Admin** to open the **Booking desk**, where you can:
   - View all incoming customer bookings
   - Assign a photographer (moves booking from `WAITING_LIST` to `CONFIRMED` and starts the 48-hour advance window)
   - Mark advance received (simulated)
   - Mark a booking `COMPLETED` (shows the 80% balance due on the invoice)
   - Review or cancel a booking after confirming the photographer was informed
3. Regular customer accounts do **not** see the **Admin** button and cannot call admin API routes (the server blocks them).

---

## Quick Troubleshooting

- **Member registered but did not become Admin:** Check for typos in `.env`, make sure emails are separated by commas (not semicolons), restart the server, and have the member log out and log back in.
- **More than 8 emails pasted:** Only the first 8 valid unique emails in `ADMIN_EMAILS` (plus `ADMIN_EMAIL` if set) receive automatic Admin access.
- **Keeping `.env` safe:** Never commit `.env` to GitHub, send it in group chats, or include it in a zip file. Only `.env.example` (with blank placeholders) belongs in the shared repository.
