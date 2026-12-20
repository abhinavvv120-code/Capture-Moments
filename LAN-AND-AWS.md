# Running on Your Laptop Today, Deploying to AWS Tomorrow

CaptureMoments uses **zero external npm packages** (pure Node.js built-ins) and binds to `0.0.0.0`, so you can run it on your laptop for a live Wi-Fi demo today and deploy the same app to AWS tomorrow.

---

## Part 1: Run on Your Laptop Today (Same Wi-Fi Demo)

### 1. Start the server
- **Windows:** double-click `start.bat` (or run `npm start` inside the project folder).
- **Mac / Linux:** run `./start.sh` (or `npm start`).

On startup, the terminal prints:
- Your **Local** URL (`http://localhost:3000`)
- Your detected **Wi-Fi / LAN** URL (`http://<your-laptop-IP>:3000`)
- Quick commands to check your laptop IP manually if needed:
  - Windows: `ipconfig` (look for **IPv4 Address** under Wi-Fi)
  - Mac: `ipconfig getifaddr en0`
  - Linux: `hostname -I`

### 2. Share with teammates on the same Wi-Fi
1. Make sure every phone or laptop is connected to the **same Wi-Fi network** as your laptop.
2. **Allow Node.js in Windows Firewall** (first time only):
   - When Windows Defender Firewall pops up, check **Private networks** and click **Allow access**.
   - If you dismissed it earlier: open **Windows Security → Firewall & network protection → Allow an app through firewall**, find **Node.js JavaScript Runtime**, and enable **Private**.
3. **Keep your laptop plugged in** and disable sleep mode during the demo so the server does not drop connections.
4. **Register your admin accounts first** (see `ADMIN-ACCESS.md`) before sharing the Wi-Fi link with classmates or testers.
5. Teammates open the printed `http://<laptop-IP>:3000` link in their browser.

### 3. Local database & backup before demos
On the very first run, CaptureMoments automatically creates and seeds `data/database.json` with:
- 12 photographers (with 96 portfolio photos)
- Occasions, cities, packages, and sample reviews

**Back up your database before any important demo:**
- Windows (Command Prompt): `copy data\database.json data\database-backup.json`
- Mac / Linux: `cp data/database.json data/database-backup.json`

To restore after a practice run, stop the server, copy `database-backup.json` back over `data/database.json`, and start the server again. To reset cleanly to fresh seed data, stop the server, delete `data/database.json`, and restart.

> **Do not share `data/database.json`, `.env`, or `data/.runtime-secret`** in GitHub or zip files — they stay local to your machine.

---

## Part 2: Deploy to AWS Tomorrow

When you are ready to host CaptureMoments publicly on AWS, the app already maps cleanly to standard AWS services:

| Layer | AWS Service | What It Hosts |
| --- | --- | --- |
| Frontend & Photos | **S3 + CloudFront** | Static files under `public/` (`public/photos/`, `public/occasions/`) |
| Backend Server | **EC2** | Node.js app (`npm start` behind HTTPS / reverse proxy) |
| Database | **RDS MySQL** | Structured tables ready in `schema.sql` |
| Notifications | **SNS + Lambda** | Booking, advance, and cancellation alerts (see `PAYMENTS.md`) |
| Access & Secrets | **IAM** | Least-privilege roles and environment variables (never hardcoded keys) |
| Monitoring | **CloudWatch** | Server logs, uptime checks, and error alarms |
| Cost Control | **AWS Billing Alarm** | **Set this up first** before launching resources |

For step-by-step setup details and commands, see:
- `AWS-DEPLOY-PLAYBOOK.md` — full AWS walkthrough
- `README.md` — project overview, run steps, photo credits, and AWS architecture summary
- `schema.sql` — MySQL schema ready to import into RDS when migrating from `data/database.json`
