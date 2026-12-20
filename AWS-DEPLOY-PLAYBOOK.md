# CaptureMoments — AWS Deploy Playbook

Use this **when the college AWS account arrives (Mon 21 Dec 2026 or
later)**. Do the steps in order. One step at a time; verify each step
before the next. Region: **Mumbai (ap-south-1)** for everything — check
the region name at the top-right of the AWS console before every step.

> ⛔ **Never share** the AWS root password, access keys, RDS password, or
> your app admin password — not in chat, not in GitHub, not in
> screenshots. If a secret appears in a screenshot/commit, change
> (rotate) it immediately; deleting the message is not enough.
> ⛔ **Never commit** `data/` (accounts/bookings), `.env`, or the
> JWT/token secret. `.gitignore` blocks them — never force-add.

---

## Step 0 — Before touching AWS (15 min, on your laptop)

- [ ] App runs locally: `start.bat` → http://localhost:3000 ✔
- [ ] `npm test` passes.
- [ ] Code is in the private GitHub repo; `data/` and `.env` are NOT in it.
- [ ] Notebook ready: you will write down resource names/IDs (never
      passwords) so cleanup is easy later.

## Step 1 — Verify the account type, then Billing Alarm + Budget FIRST

**First, record what account the college actually gave you.** AWS changed
Free Tier for new accounts on **15 July 2025**: new accounts get **$100
credit at sign-up + up to $100 more** for activities, and choose a
**Free plan** (6 months or until credits run out) or a Paid plan — they
do **not** get the legacy 12-month "750 free hours" EC2/RDS allowances.
Older accounts may still be on legacy Free Tier. In the Billing console,
write in your notebook: Free vs Paid plan, credit balance and expiry,
whether the account is college-managed/in an Organization, and the
trainer-required region. If a guide or instruction assumes legacy free
tier, check it against the console before following it — that mismatch
is how credits get burned.

Then create the guardrails, before any server. This is your safety net.
Note: Budgets and billing alarms **alert**; they do not stop resources,
and billing data is delayed — early warning is the protection.

1. Console → **Billing and Cost Management** → **Budgets** → Create
   budget → **Zero spend budget** (alerts at the first ₹/$ of spend) or a
   small monthly budget (e.g. $5). Add **your email** for alerts.
2. **CloudWatch → Alarms → Create alarm** → Billing → EstimatedCharges →
   threshold small (e.g. $5) → notify your email (SNS topic). Confirm the
   email subscription link AWS sends you. Billing metrics live in
   **us-east-1** even though your resources run in ap-south-1 — create
   the billing alarm there, and enable billing alerts in Billing
   preferences first or it cannot fire.
3. Check the **Free Tier / credits** page in Billing so you know your
   remaining credits and expiry dates.

✔ Verify: budget shows in the list; confirmation email received.

## Step 2 — IAM (never work as root)

1. If the college gave you an IAM user, use that. If you only have root:
   create an IAM user for yourself with MFA, then sign out of root and
   use the IAM user. **Root is only for billing/account emergencies.**
2. Create an **IAM role for EC2** (`capturemoments-ec2-role`) with only:
   publish to the one SNS topic (Step 7) and read the one secret
   (Step 4). Nothing more — least privilege.
3. Do **not** create access keys unless a step truly needs them. If you
   must, store them only on your laptop, never in code/git/chat.

## Step 3 — RDS MySQL (database)

1. Console → **RDS → Create database** → MySQL 8.0 → smallest eligible
   instance class the console offers for your plan/credits (for example
   **db.t3.micro** — verify eligibility in the console, do not assume
   legacy free-tier hours) → storage 20 GB → **Single-AZ** (Multi-AZ
   costs extra).
2. DB identifier: `capturemoments-db`. Master username/password: create a
   strong password, save it in your password manager/notebook offline —
   never in chat/git.
3. **Public access: No.** Security group: allow MySQL (3306) **only from
   the EC2 security group** (create/select it here; never `0.0.0.0/0`).
4. Turn OFF automatic minor upgrades surprises is optional; **turn OFF
   deletion protection only when you are ready to clean up** (Step 9).
   Note: automated backups within free tier are fine.
5. After it is "Available", from EC2 (Step 5) connect and run
   `db/schema.sql`, then seed the catalogue (12 photographers etc.).

✔ Verify: status Available; endpoint noted in notebook (endpoint is not
a secret, password is).

## Step 4 — Secrets Manager (secrets out of code)

1. Console → **Secrets Manager → Store a new secret**: RDS password +
   a long random `JWT_SECRET` (generate locally; see `.env.example`).
2. EC2 role (Step 2) may read **only this secret**.
3. App environment variables on EC2 (`DB_HOST`, `DB_NAME`, `DB_USER`,
   `DB_PASSWORD`, `JWT_SECRET`, `AWS_REGION=ap-south-1`,
   `SNS_TOPIC_ARN`) come from this secret at deploy time — never
   hard-coded, never committed.

## Step 5 — EC2 (backend API)

1. Console → **EC2 → Launch instance** → Amazon Linux 2023 (or Ubuntu) →
   smallest eligible size for your plan/credits (for example **t3.micro**
   — verify in the console) → key pair: create and download the `.pem`
   once, keep it private on your laptop.
2. Security group `capturemoments-ec2-sg`: **80/443 from anywhere**,
   **22 (SSH) from My IP only**. Never open 22 or 3306 to the world.
3. Attach IAM role `capturemoments-ec2-role` (Step 2).
4. SSH in, install Node 20, clone the **private** repo (use a deploy key
   or GitHub token entered only on the server), set env vars (Step 4),
   run the app under **PM2** behind **Nginx** (Nginx on 80 → Node on
   3000, `HOST=127.0.0.1`).
5. Run `db/schema.sql` against RDS from here; seed catalogue.

✔ Verify: `curl http://<ec2-public-ip>/api/health` returns OK; booking
flow works end-to-end against RDS before you continue.

> Note: switching the app from JSON file to RDS is the one code change
> in this phase — do it carefully, keep `npm test` green, and keep the
> local JSON mode working for offline demos.

## Step 6 — S3 + CloudFront (frontend)

1. Console → **S3 → Create bucket** `capturemoments-frontend-<unique>` in
   ap-south-1. Upload the contents of `public/`.
2. Console → **CloudFront → Create distribution** → origin = that bucket
   (use Origin Access Control; bucket stays private) → HTTPS, compression
   on, default root object `index.html`.
3. Point the frontend's API base URL at the EC2 endpoint (HTTPS via
   CloudFront/ALB or your domain if you add one). Re-upload changed files
   and invalidate CloudFront cache (`/*`) after each frontend update.

✔ Verify: CloudFront URL loads the site; photographers list loads from
the EC2 API; a test booking completes.

## Step 7 — SNS + Lambda (notifications)

1. Console → **SNS → Create topic** `capturemoments-notifications`.
2. Console → **Lambda → Create function** (Node.js) that receives the
   booking event and sends the customer email (via SES if verified, or
   SNS email subscription for the demo). Subscribe **your own email
   first** and confirm it, so you can prove delivery in the viva.
3. EC2 role may publish to this topic only. App publishes on
   BOOKING_CREATED / CONFIRMED / COMPLETED / CANCELLED — same events as
   today's notification log.

✔ Verify: make a test booking, assign it as admin, email arrives.

## Step 8 — CloudWatch (monitoring)

1. Ship the app's JSON logs to **CloudWatch Logs** (CloudWatch agent or
   PM2 log forwarding).
2. Alarms: EC2 CPU high, API 5xx/errors, and keep the **Billing alarm**
   from Step 1 until everything is deleted.

✔ Verify: logs visible in CloudWatch; test alarm email received.

---

## Step 9 — Cleanup after demo/viva (avoid surprise charges) ⚠️

EC2 and RDS **bill by the hour even when idle**. When the demo is done
and marks are recorded, delete in this order:

1. **EC2** → select instance → **Terminate** (stopping still charges for
   the disk; terminate when truly done). Release any Elastic IP.
2. **RDS** → select `capturemoments-db` → **Delete** → uncheck deletion
   protection if set → **skip final snapshot** if you don't need the data
   (snapshots cost storage).
3. **S3** → empty the bucket → delete the bucket.
4. **CloudFront** → Disable distribution → wait → Delete.
5. **SNS** topic + **Lambda** function → delete.
6. **Secrets Manager** secret → schedule deletion.
7. Keep the **Billing Alarm/Budget** for a few more days; check Billing
   the next day to confirm charges have stopped. Then remove if the
   college asks.

✔ Verify: Billing → Bills shows no running EC2/RDS charges the next day.

## Free-plan / credit guardrails (every time you open the console)

- Region = **ap-south-1 (Mumbai)**. Resources in another region still bill.
- Instance sizes: **smallest eligible EC2 / RDS only** (e.g. t3.micro /
  db.t3.micro where eligible). Bigger = credits burned faster.
- Know your **credit balance and expiry**; on a Free plan the account
  can close when credits end — export anything you need before then.
- One EC2 + one RDS. Delete test duplicates immediately.
- No NAT Gateway, no load balancer left running, no Elastic IP unused —
  these quietly cost money. (Add ALB/Auto Scaling only when scaling is
  the lesson, then delete.)
- Check **Billing → credits/Free Tier** weekly during the project.

## Troubleshooting

| Problem | Likely cause → fix |
|---|---|
| Local: "Port 3000 is busy" | Old server still running → close old `start.bat` window / `Ctrl+C`, restart. Or `set PORT=3001` → `node server.js` → localhost:3001 |
| Local: page shows old version | Old server from another folder → stop it, start from the V4.1 folder; hard-refresh `Ctrl+Shift+R` |
| `git pull` conflict | You edited the same file in two places → `git status` to see files; keep the newer correct version; never resolve by committing `data/` or `.env`. Ask before force-pushing — **never force-push `main`** |
| EC2 site not loading | Security group missing 80/443, or Nginx/PM2 down → check SG, `pm2 status`, Nginx logs |
| API can't reach RDS | RDS SG must allow 3306 **from EC2 SG**; check `DB_HOST` endpoint and region |
| CloudFront shows old frontend | Cache → create invalidation `/*` after upload |
| No notification email | SNS subscription not confirmed (check inbox/spam), or Lambda error → CloudWatch Logs for the function |
| Unexpected bill | Billing → Cost Explorer by service → delete the running resource (Step 9 order); budget alarm should have warned you |
| Local problems (port, password, secret, Git pull, offline photos, corrupt db) | See **`TROUBLESHOOTING.md`** in this folder |

## Final checklist before calling it "live on AWS"

- [ ] Billing alarm + budget active, email confirmed
- [ ] No root usage; EC2 role least-privilege; SSH from your IP only
- [ ] RDS private, 3306 only from EC2 SG, schema + seed loaded
- [ ] Secrets in Secrets Manager; nothing secret in git/chat/screenshots
- [ ] CloudFront URL works; full booking → assign → email flow tested
- [ ] Cleanup date decided and written in your notebook
