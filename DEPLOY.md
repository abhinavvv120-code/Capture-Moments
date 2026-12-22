# CaptureMoments — Deploy Guide

> **CAPTUREMOMENTS V7 · AWS + intro build · 22 Dec 2026.** For the complete AWS architecture, CloudFormation template, step-by-step deployment, viva mapping, cost traps and teardown, read [AWS-DEPLOYMENT.md](AWS-DEPLOYMENT.md). Pages: `/` (intro + home), `/login`, `/signup`, `/admin`.

Deploy-ready package. ChatGPT build + 96 portfolio photos + hero/occasion photos + photography quote. Zero npm dependencies, Node.js 18+.

## Run locally (demo in 1 minute)

- Windows: double-click `start.bat` → opens http://localhost:3000
- macOS/Linux: `./start.sh` → http://localhost:3000
- Any platform: `npm start` (or `node server/server.js`)
- Set `ADMIN_EMAILS` in `.env` first (copy `.env.example` to `.env`) with the 8 members' emails — each registers with that email and becomes Admin. See ADMIN-ACCESS.md. Register admins before sharing the link. Today on the laptop / tomorrow on AWS: LAN-AND-AWS.md. Money flow: PAYMENTS.md.
- Verify: `npm test` and `node tools/check-photos.js`

## Deploy on AWS (college account, ap-south-1 Mumbai)

Do these in order. Set the billing alarm FIRST, before creating resources.

1. **Billing alarm / budget (cost control):** AWS Billing → Budgets → create a small monthly budget with email alert. Billing metrics live in us-east-1. Check your account plan/credits and region before creating anything.
2. **IAM:** Create an IAM user/role for deployment with least privilege. Never use root access keys. EC2 gets an instance role with only the S3/SNS/CloudWatch actions it needs. Never put AWS keys in code, `.env` committed to Git, or chat.
3. **S3 + CloudFront (frontend + photos):** Create a private S3 bucket, upload `public/` (index.html, css/, js/, assets/, photos/, occasions/). Put CloudFront in front with Origin Access Control and HTTPS. Keep the bucket private; invalidate cache after each release.
4. **EC2 (backend API):** Launch a small instance (free-credit eligible), install Node.js 18+, copy `server/`, `data/seed.js`, `data/photos.json`, `package.json`, set env vars (`HOST=0.0.0.0`, `PORT`, `ADMIN_EMAILS` (the 8 members), a long random `JWT_SECRET` only you know, `COOKIE_SECURE=true` behind HTTPS). Run with a service manager (systemd/pm2) so it restarts. Put it behind HTTPS (ALB or CloudFront) for a public demo.
5. **RDS MySQL (database):** Create a small RDS MySQL instance in ap-south-1, apply `schema.sql`, and migrate from the local JSON store (`data/database.json` is a teaching store for local/demo use). Restrict the security group so only the EC2 instance can reach RDS. Never expose RDS publicly.
6. **SNS + Lambda (notifications):** Create an SNS topic for booking events (created, assigned, advance-missed, cancelled, rescheduled, completed), subscribe a Lambda that sends email. Confirm the email subscription. Locally these notifications are simulated in the admin notification log until SNS is wired.
7. **CloudWatch (monitoring):** Ship EC2 app logs to CloudWatch Logs with a retention limit, add alarms for errors/CPU/disk. Never log passwords, tokens, or personal booking notes.

## After the demo (avoid charges)

- Stop the EC2 instance and delete the RDS instance when the demo/viva is done.
- Keep the S3 bucket + CloudFront only if you want the static site to stay up; check the billing dashboard.

## Honest limits

- Sample data: photographer names, reviews, and Unsplash portfolio/occasion photos are illustrative, disclosed in the footer. Not real businesses or real photographer work.
- Advance payment is simulated (recorded in-app, no payment gateway). Email/SNS is simulated until step 6 is done.
- Local JSON database is for demo scale; RDS migration is step 5 for production.
