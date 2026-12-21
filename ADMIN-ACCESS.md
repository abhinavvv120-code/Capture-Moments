# Admin access for 8 members — simple steps

All 8 members can be admins at the same time. Each admin can assign
photographers, record advances, complete bookings, block dates, and see the
admin panel. The admin panel shows how many admins exist (the `admins` count).

## What you do (one time)

1. **Collect the 8 members' email addresses.** Ask each member which email
   they will register with. Do not guess emails — a wrong email means that
   member does not get admin access.
2. In the project folder, copy `.env.example` to a new file named `.env`.
3. In `.env`, write the 8 emails on one line, separated by commas:

   ```text
   ADMIN_EMAILS=member1@example.com, member2@example.com, member3@example.com, member4@example.com, member5@example.com, member6@example.com, member7@example.com, member8@example.com
   ```

   Replace those example addresses with the real 8 emails. `ADMIN_EMAIL`
   (single) still works too and is added to the same list.
4. Start the server again (`start.bat`). Settings are read only at startup.
5. **Each member registers** on the website using exactly the email you put
   in the list. They become ADMIN automatically — no approval step.
6. If a member already registered before you added their email, they only
   need to **sign out and sign in again** — login promotes them to admin.

## Rules to remember

- Only emails in `ADMIN_EMAILS` / `ADMIN_EMAIL` become admins. Everyone else
  who registers is a normal customer.
- If the list is empty, the very first registered account becomes the only
  admin (old behaviour). For the team demo, always fill the list first and
  register the admins before sharing the link.
- Never commit or share `.env`. It is already in `.gitignore`.
- To remove an admin later: remove their email from `.env`, restart, and
  change their role in the database (or ask for help). Removing the email
  alone does not demote an existing admin account.
- On AWS tomorrow, set the same `ADMIN_EMAILS` value as an environment
  variable on the EC2 server — see DEPLOY.md. Never put it in code or GitHub.
