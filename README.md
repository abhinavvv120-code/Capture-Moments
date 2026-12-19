# CaptureMoments – AWS-Powered Photographer Booking System

Welcome! **CaptureMoments** is a complete website for discovering and booking Indian wedding and event photographers across 9 cities with transparent rupee (`₹`) pricing, live 20% advance calculation, a Waiting List → Cameraman Assignment → Confirmed workflow, and an Admin Dashboard.

---

## How to Run in One Simple Step (No Coding Needed!)

### Option A — Double-Click Start (Windows)
1. Make sure **Node.js** is installed (if you see a Node.js error, install the **LTS** version from [nodejs.org](https://nodejs.org/)).
2. Double-click **`start.bat`** inside this folder.
3. Your browser will open automatically at **`http://localhost:3000`**.

### Option B — One Simple Terminal Command
Open PowerShell or Command Prompt inside this folder and run:

```bash
npm start
```
*(If running for the very first time and `node_modules` is not installed yet, run `npm install` once first, then `npm start`.)*

Then open **`http://localhost:3000`** in Chrome, Edge, or any browser.

---

## How to Use the Website (Step-by-Step)

1. **Browse, Search & Filter Photographers**
   - Filter by **9 Cities**: Tirupati, Hyderabad, Bengaluru, Chennai, Mumbai, Jaipur, Udaipur, Kochi, Goa.
   - Filter by **10 Events**: Wedding, Engagement, Haldi/Mehendi/Sangeet, Birthday, Baby Shower, Housewarming, Corporate, College Fest, Portrait, Product Shoot.
   - Filter by **Max Budget** or **Favourites**, and sort by **Highest Rated** or **Price**.

2. **View Profile, Portfolio & Packages**
   - Click **Profile** or **Book Now** on any of the 12 photographers.
   - View their **Portfolio Gallery** (click any photo to enlarge), compare **Basic / Standard / Premium** packages, read or write **Reviews**, and save **Favourites (♥)**.

3. **Book a Photographer (Waiting List First)**
   - Pick your Package, Event, City, Start Date, and Number of Days.
   - The form calculates **Total Price**, **20% Advance**, and **80% Balance** live.
   - It automatically blocks **double-booking** if that photographer is already reserved on your chosen date.
   - Submitting places your booking into the **Waiting List** with a unique Booking ID (like `CM-2026-1001`).

4. **Set Up & Use the Admin Dashboard**
   - Click **Admin Portal** in the top menu.
   - **First time only**: You will see a **First-Time Admin Setup** form—choose your own Admin email and password right in the browser (no passwords are hardcoded!).
   - Inside the Admin Dashboard you can see **Revenue Stats**, view the **Waiting List**, pick a **Cameraman**, and click **Assign Cameraman & Confirm**.
   - As soon as Admin confirms, the booking status updates live to **Confirmed** on **My Bookings**.

5. **Cancel a Booking**
   - Open **My Bookings**, click **Cancel Booking**, and tick the mandatory confirmation checkbox stating that **you have informed the photographer**. Without that confirmation, cancellation is blocked.

---

## Switching from Local JSON to AWS RDS MySQL (Later)

Right now, all data saves automatically into a local file (`data/db.json`) so everything works offline without setting up a database.

When you are ready to connect **Amazon RDS (MySQL)**:
1. Copy `.env.example` to `.env`.
2. Change `DB_DRIVER=json` to `DB_DRIVER=mysql`.
3. Fill in your `RDS_HOST`, `RDS_USER`, `RDS_PASSWORD`, and `RDS_DATABASE` inside `.env` (never write passwords directly in code files).
4. Run `npm start` — the app automatically creates the MySQL tables from `db/schema.sql` and seeds the 12 photographers.

---

## How Each Part Maps to AWS Services

| App Layer | Local Mode (Now) | AWS Production Service |
| :--- | :--- | :--- |
| **Frontend (`public/`)** | Served by Express | **Amazon S3 + CloudFront** (fast global HTTPS website hosting) |
| **Backend (`server.js`)** | Local Node.js process | **Amazon EC2** (behind Nginx / Application Load Balancer) |
| **Database (`db/`)** | Local JSON (`data/db.json`) | **Amazon RDS for MySQL** (`DB_DRIVER=mysql`) |
| **Photos (`public/images/`)** | Local `/images` folder | **Amazon S3 + CloudFront** (`S3_BUCKET_NAME` / `CLOUDFRONT_URL`) |
| **Email Alerts (`services/notificationService.js`)** | Saved in local log | **Amazon SNS + AWS Lambda** (`SNS_TOPIC_ARN` / `LAMBDA_NOTIFY_FUNCTION`) |
| **Security (`middleware/auth.js`)** | Bcrypt + JWT + `.env` | **AWS IAM Roles** + Secrets Manager (zero hardcoded keys) |
| **Monitoring (`middleware/logger.js`)** | Terminal JSON logs | **Amazon CloudWatch Logs & Alarms** |
| **Cost Control** | Free locally | **AWS Billing Alarm** (email alert if monthly cost passes your limit) |

---

## Quick Health Check / Automated Test
To verify all APIs, double-booking protection, 20% advance math, cameraman confirmation, and cancellation rules automatically:

```bash
npm test
```
