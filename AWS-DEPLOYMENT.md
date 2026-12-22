# CaptureMoments on Amazon AWS — simple deployment guide

**Build:** CAPTUREMOMENTS V7 · AWS + intro build · 22 Dec 2026
**Region:** `ap-south-1` (Mumbai) for app resources. Billing/Budgets metrics live in `us-east-1`.

> **Honest status:** the code, configuration and templates in this project are
> complete and tested locally in **simulated mode**. No real AWS resource has
> been created yet. Actual deployment needs **your** AWS sign-in with MFA and
> your approval of possible costs. Nobody should ask you for AWS keys or
> passwords in chat — never share them.

## The complete architecture

```text
Visitor browser
  |
  |-- CloudFront (HTTPS, global cache)
  |      `-- private S3 bucket (frontend + 114 photos, Origin Access Control)
  |
  `-- EC2 instance (Node.js backend, IAM instance profile - no keys in code)
         |-- RDS MySQL (private subnets, only EC2 can connect)
         |-- SNS topic -> Lambda (booking notifications)
         |-- CloudWatch Logs + alarms
         `-- Secrets Manager / SSM (JWT secret, DB password)

Cost control: AWS Budgets + billing alarm FIRST, before creating anything.
Optional: ACM certificate + Route 53 for a custom domain.
Network: VPC with one public subnet (EC2) and two private subnets (RDS).
No NAT gateway - it is a classic idle-cost trap and the demo does not need it.
```

Files that implement this:

| File | What it is |
|---|---|
| `aws/cloudformation.yaml` | One template creating VPC, security groups, private S3 + CloudFront OAC, EC2 + IAM role, RDS MySQL, SNS + Lambda, CloudWatch log group/alarm and the AWS Budget (28 resources). |
| `aws/lambda/index.js` | The notification Lambda source (also inlined in the template). |
| `aws/iam-policy.json` | Least-privilege policy for the EC2 role: publish to one SNS topic, read one photo prefix, write one log group, read own secrets. |
| `server/aws.js` | App-side adapter: publishes booking events to SNS (SigV4, Node built-ins only) when `SNS_TOPIC_ARN` + instance role are present; otherwise simulated local log. Powers the admin AWS status page. |
| `schema.sql` | RDS MySQL schema + migration starting point. |
| `.env.example` | Every AWS environment variable, with empty (simulated) defaults. |

## Feature -> AWS service (viva mapping)

| Website feature | AWS service | One-line explanation |
|---|---|---|
| Homepage, login/signup/admin pages, CSS/JS | S3 + CloudFront | Static files in a private bucket, served fast over HTTPS through CloudFront OAC. |
| 114 photographer/occasion/hero photos | S3 + CloudFront | Same private bucket; CloudFront caches photos near visitors. Bucket is never public. |
| Login, signup, bookings API | EC2 | The Node.js server runs on EC2 with an IAM instance profile, so no access keys exist in code. |
| Users, bookings, reviews data | RDS MySQL | Managed relational database in private subnets; `schema.sql` is the schema. Local demo uses a JSON file. |
| Booking created/assigned/advance-missed emails | SNS + Lambda | The app publishes an event to SNS; Lambda receives it and logs/sends the message. |
| Permissions | IAM | Least-privilege role: only the exact topic, bucket prefix, log group and secrets the app needs. |
| Logs and health alarms | CloudWatch | App logs with 14-day retention; CPU alarm notifies through SNS. |
| Cost safety | AWS Budgets + Billing Alarm | Alerts at 50/80/100% of a small monthly budget, created before anything else. |
| Passwords/secrets | Secrets Manager / SSM | JWT secret and DB password live in a managed secret store, never in Git. RDS master password is Secrets-Manager-managed. |
| Network isolation | VPC + Security Groups | EC2 public, RDS private; RDS accepts MySQL only from the EC2 security group. |
| Custom domain + TLS (optional) | Route 53 + ACM | Free ACM certificate; Route 53 alias to CloudFront. |

## Deploy steps (in order — do not skip step 2)

1. **Secure the account.** Sign in as root only for setup: unique password + MFA.
   Create your normal admin identity (IAM user / IAM Identity Center) with MFA.
   Never create root access keys. Never share keys/passwords in chat.
2. **Budget alarm FIRST.** Billing -> Budgets -> create a small monthly budget
   (for example US$10) with email alerts at 50%, 80% and 100%. Billing data is
   in `us-east-1`. Check your plan: Free Plan credits (about US$100 signup
   credit, expiry around 6 months after signup — check your exact dates in
   Billing) do not cover everything, and credits ending does not stop charges
   on a paid plan. Confirm the alert email actually arrives.
3. **Deploy the stack.** CloudFormation -> Create stack -> upload
   `aws/cloudformation.yaml` in region `ap-south-1`. Parameters:
   `BudgetAlertEmail` (your email), `MonthlyBudgetUsd`, `AdminEmails` (the 8
   team emails, comma-separated — typed in the console only, never committed).
   Acknowledge IAM resource creation. Wait for `CREATE_COMPLETE` and note the
   Outputs (CloudFront domain, bucket name, EC2 IP, SNS topic ARN, RDS endpoint).
4. **Upload the frontend + photos to S3.** Upload the contents of `public/`
   (index/login/signup/admin HTML, css/, js/, assets/, photos/, occasions/,
   hero/) to the private bucket. Then CloudFront -> Invalidations -> `/*`.
   Open the CloudFront domain and confirm the intro page and photos load.
5. **Put the backend on EC2.** Connect with SSM Session Manager (no SSH port
   is open). Copy the app to `/opt/capturemoments` (server/, data/seed.js,
   data/photos.json, public/, package.json). The instance already has
   `/etc/capturemoments.env` from the template with `AWS_REGION`,
   `SNS_TOPIC_ARN`, `S3_ASSET_BUCKET`, `CLOUDFRONT_DOMAIN`, `ADMIN_EMAILS`.
   Add a long random `JWT_SECRET` from Secrets Manager, then:
   `sudo systemctl enable --now capturemoments` and check
   `curl http://localhost:3000/api/health` on the instance.
6. **Database (RDS).** From EC2 only, connect to the RDS endpoint and apply
   `schema.sql`. The master password is in Secrets Manager (RDS-managed).
   Migration note: the local JSON store (`data/database.json`) is the demo
   store; moving live traffic to RDS means replacing `server/db.js` calls with
   SQL repository methods + transactions — the schema and env wiring
   (`DATABASE_URL`) are ready, the code migration is a deliberate next step,
   not silently half-done. For the college demo, EC2 + JSON + real SNS is a
   truthful, working middle state; say exactly that in the viva.
7. **Notifications (SNS + Lambda).** Already wired: with `SNS_TOPIC_ARN` set
   and the instance role attached, every booking event publishes to SNS and
   the Lambda logs it to CloudWatch (`/aws/lambda/capturemoments-notifications`).
   For real email, subscribe your email to the SNS topic and confirm the
   subscription email, or verify an SES identity and send from the Lambda.
   Test: create a booking, then check the admin notification log shows
   delivery `sns` and CloudWatch shows the Lambda log line.
8. **Verify everything.** `/api/health` shows the build marker and AWS mode;
   sign up, log in, open `/admin`, check the AWS services table flips from
   "Simulated locally" to "Configured"; check CloudWatch logs; check the
   budget page shows actual spend.
9. **Optional domain.** Route 53 hosted zone + ACM certificate in `us-east-1`
   for CloudFront, add the alias + certificate to the distribution.

## Cost traps (read before deploying)

- **RDS** bills per hour while it exists, even idle. **Public IPv4** addresses
  bill per hour. **NAT gateway** (not in this template) is a classic trap.
- CloudFront/S3/Lambda/SNS demo usage is tiny, but data transfer out can cost.
- Free Plan credits expire (check your date). After credits, a paid plan bills
  your card. The budget alert warns you — it does **not** stop spending.
- Delete the stack after the demo/viva (below). Stopping EC2 alone is not enough.

## Teardown (stop all costs)

1. CloudFormation -> Delete stack. If S3 deletion fails, empty the bucket
   first (including versions), then delete the stack again.
2. Check EC2 (instances, volumes, Elastic IPs), RDS (instances, snapshots),
   CloudFront (disabled distributions), S3 buckets, SNS topics, Lambda
   functions, CloudWatch log groups/alarms and IAM roles for leftovers.
3. Open Billing -> Cost Explorer a day later and confirm spend has stopped.
   Keep the budget alert — it costs nothing and protects you.

## Local simulated mode (laptop, no AWS account needed)

`start.bat` -> http://localhost:3000 works fully offline: login, signup,
admin, bookings and notifications (local log). The admin page AWS table
honestly shows "Simulated locally" until the environment variables above are
set on EC2. That is the correct demo state before deployment — not a bug.
