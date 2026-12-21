# Today: laptop server. Tomorrow: AWS cloud.

## Today — run the server on your laptop

1. Fill `ADMIN_EMAILS` in `.env` with the 8 members' emails first
   (see ADMIN-ACCESS.md), then double-click **`start.bat`**.
2. A server window opens and prints two kinds of links:
   - `On this laptop open: http://localhost:3000`
   - `Teammates on the same Wi-Fi open: http://192.168.x.x:3000`
     (your laptop's real Wi-Fi address is printed — use that exact link)
3. The server listens on `0.0.0.0`, so phones/laptops on the **same Wi-Fi**
   can open the teammate link. People on other networks cannot — that is
   expected and safer.
4. If Windows asks **"Allow Node.js through the firewall?"**, click
   **Allow** (private networks). Without this, teammates cannot connect.
5. **Register the 8 admins before sharing the link** with anyone else.
6. Keep the laptop **plugged in**, awake (disable sleep while demoing), and
   keep the server window open. Closing it or pressing Ctrl+C stops the site.
7. Database today: `data/database.json` is created and seeded automatically
   on first run (12 photographers, sample reviews). After the demo, copy
   that file somewhere safe as a backup before changing anything. Never edit
   it while the server is running, and never commit it to GitHub.

## Tomorrow — move to AWS cloud

Follow **DEPLOY.md** in order. Short version:

1. **Billing alarm / budget first** (before creating anything) so the free
   credits cannot surprise you.
2. **IAM** least-privilege user/role — never use root keys in the app.
3. **S3 (private) + CloudFront** for the frontend and photos.
4. **EC2** running this same Node server (`HOST=0.0.0.0`, `ADMIN_EMAILS`,
   long random `JWT_SECRET` only you know, `COOKIE_SECURE=true` behind HTTPS).
5. **RDS MySQL** as the real database: apply `schema.sql`, migrate from the
   local JSON file, security group allows only the EC2 instance.
6. **SNS + Lambda** for real booking/payment notifications (the notification
   log in the admin panel is the simulated version).
7. **CloudWatch** logs/alarms. After the demo: stop EC2, delete RDS, and
   check billing so no charges continue.
