# CaptureMoments — Viva Q&A (20 questions)

Simple, speakable English answers. Read each answer aloud twice tonight.
If you forget a line, say the **first sentence only** — it carries the
main point. Never invent: if you don't know, say *"I don't know that yet,
sir/madam, but I can find out."* That is a safe, honest answer.

**Golden honesty line:** *"Today it runs on my laptop. Our college AWS
account comes on Monday, 21st December, and then I will deploy it. The
AWS design and database schema are ready."*

---

### The project
**1. What is your project?**
"CaptureMoments is a photographer booking system. It has 12
photographers, 9 Indian cities, and 10 event types. The customer first
joins a waiting list for zero rupees. After a photographer is assigned,
only then the 20 percent advance is due."

**2. Why a waiting list? Why not direct booking?**
"For trust. The customer should not pay before a real photographer is
confirmed. Also, the admin can check the date and assign the correct
photographer. So both sides are safe."

**3. Explain the booking flow.**
"First, the customer requests a booking — status is Waiting List, amount
due is zero. Second, the admin assigns a photographer — status becomes
Confirmed, and the 20 percent advance becomes due. Third, after the
event, it becomes Completed, and then the customer can write a review.
Cancellation is possible, but only after informing the photographer."

**4. How do you stop double-booking?**
"The server checks the dates before saving. If that photographer is
already booked on overlapping dates, the server rejects it with error
409, conflict. Same-day bookings are also blocked. In RDS, this check
runs inside a transaction, so two people cannot book the same date at
the same time."

**5. How do reviews stay honest?**
"A review is allowed only after a confirmed or completed booking with
that photographer, and only one review per booking. This rule is in the
code, and also in the database — a UNIQUE constraint on booking_id. So
fake reviews are not possible."

### AWS services
**6. Which AWS services will you use, and why?**
"S3 and CloudFront for the frontend, EC2 for the backend API, RDS MySQL
for the database, SNS and Lambda for notifications, IAM for access
control, CloudWatch for monitoring, and Billing Alarm for cost control.
Each service has one clear job."

**7. What is S3? Why CloudFront with it?**
"S3 stores files — our HTML, CSS, JavaScript, and photos. CloudFront is
a CDN; it copies those files near the user, so the website loads fast
in every city. It also gives HTTPS."

**8. What is EC2? Why not only S3?**
"EC2 is a virtual server in the cloud. S3 can only serve static files;
it cannot run my Node.js API or check bookings. So the backend runs on
EC2, and the frontend stays on S3."

**9. What is RDS? Why not keep the JSON file?**
"RDS is a managed database — we use MySQL. Locally I use a JSON file
because it is simple for development. But JSON has no transactions, no
constraints, and no backups. RDS gives all three, and my schema file is
already ready."

**10. What are SNS and Lambda in your project?**
"When a booking is confirmed, the system must inform the customer. SNS
publishes the event, and Lambda runs small code to send the email. We
don't need to run a mail server. Locally, I simulate this with a
notification log in the admin dashboard."

**11. What is IAM? How will you use it?**
"IAM controls who can do what in AWS. We will not use the root account
for daily work. The EC2 server gets one role with least privilege — it
can publish to one SNS topic and read one secret, nothing more."

**12. What is CloudWatch?**
"CloudWatch collects logs and metrics. My app already writes structured
JSON logs. On AWS, CloudWatch will store them, and alarms will warn us
if errors increase or CPU is very high."

### Architecture, database, security
**13. Explain your architecture.**
"Browser talks to the frontend on S3 and CloudFront. The frontend calls
the Node.js API on EC2. The API reads and writes RDS MySQL. Booking
events go to SNS and Lambda for notifications. IAM controls access,
CloudWatch monitors, and a Billing Alarm controls cost."

**14. What tables are in your database?**
"Users, photographers, packages, portfolio images, booked dates,
bookings, booking timeline, reviews, and notifications. The bookings
table is the heart — it stores status, total price, 20 percent advance,
and 80 percent balance, with checks so the money always adds up."

**15. How are passwords stored?**
"Never as plain text. We use scrypt hashing with a random salt for every
user. Even if someone sees the database, they cannot read the
passwords. Login sessions use signed tokens with expiry."

**16. How is your app secured?**
"Password hashing, signed session tokens, rate limiting on login
attempts, input validation, security headers, and role checks — only
the admin can assign bookings. Secrets stay in environment variables,
never in code or GitHub. On AWS, they go into Secrets Manager."

**17. Why zero dependencies? Why no framework?**
"Nothing to install, nothing to break, and a smaller attack surface.
Deployment on EC2 becomes simple — copy the folder and run Node. It
also shows I understand HTTP and authentication fundamentals directly."

### Scaling and cost
**18. How will it scale if many users come?**
"First, static files move to S3 and CloudFront, which scale almost
free. The API is stateless, so we can add more EC2 servers behind a
load balancer with Auto Scaling. RDS can grow, and read replicas can
handle heavy catalogue reading."

**19. What will it cost? What is the free tier?**
"We will use free-tier sizes — a small EC2 instance and a small RDS
instance. Before creating anything, we will set a Billing Alarm and a
Budget, so we get an alert before any surprise bill. After the demo, we
will delete EC2 and RDS, because they charge by the hour even when
idle."

**20. Is it live on AWS now? What is pending?**
"Honestly, not yet. Today it runs locally on my laptop, with a JSON
database and a ready RDS schema. Our college AWS account comes on
Monday, 21st December. My deployment order is: billing alarm first,
then IAM, RDS, EC2, S3 with CloudFront, SNS with Lambda, and
CloudWatch. Real payments are also pending — today we only show amounts
due, no payment gateway."

---

## If they ask something extra
- **"Which region?"** — "Mumbai, ap-south-1, because our users are in
  India, so latency is low."
- **"What if EC2 crashes?"** — "CloudWatch alarm informs us; with Auto
  Scaling and a load balancer, a new instance starts automatically.
  Data is safe in RDS, not on the EC2 disk."
- **"Team or solo?"** — Answer truthfully about your team and your part.
  Know your own part deeply: booking flow, waiting-list logic, AWS
  mapping.
- **Don't know?** — "I don't know that yet, sir/madam." Then stop.
  Guessing wrong is worse.
