# Payments & Money Flow (Plain-English Guide)

CaptureMoments includes a **complete simulated booking and payment flow** designed for safe college demos. **No real money is charged, no card or UPI details are collected, and no real payment gateway is connected.**

---

## How the Booking Money Flow Works

1. **Customer books a photographer**
   - Status: `WAITING_LIST`
   - Pay today: **₹0**
   - Nothing is charged when requesting a date.

2. **Admin assigns a photographer**
   - Status: `CONFIRMED`
   - **20% advance** becomes due, with a **48-hour deadline** to confirm the date.
   - The booking record and notification log record the due amount and deadline.

3. **Advance is recorded (simulated payment)**
   - Either the **customer** clicks **Record advance (simulated)** in their bookings list, **or** the **admin** marks the advance received in the Booking desk.
   - Both actions are clearly labelled as simulated payments.
   - Once recorded, the event date is **locked** and an `advance-recorded` notification is logged.

4. **If the 48-hour advance deadline is missed**
   - The server automatically checks expired advance deadlines.
   - The photographer is released, the booking returns to `WAITING_LIST`, and a notification is recorded.
   - A late advance click is blocked until an admin assigns the photographer again.

5. **Event finishes — Admin marks `COMPLETED`**
   - The remaining **80% balance** becomes due.
   - Opening the **Invoice / Receipt** shows:
     - **Total** booking amount
     - **Advance (20%)** paid (or due)
     - **Remaining balance (80%)**
     - **Amount due now**

6. **Cancellation & Refund Note**
   - A confirmed booking can only be cancelled **after confirming the photographer has been informed**.
   - If the customer had already recorded the simulated 20% advance and cancels **before the event date**, the booking and invoice display a **full simulated advance refund note** showing the refunded advance amount.
   - If cancelled on or after the event date, the refund note flags it for manual review instead.

---

## Where Does Money Go in a Real Website?

In a real production business (outside this college project), money flows like this:

```
Customer (UPI / Card / NetBanking)
   → Regulated Payment Gateway (e.g. Razorpay or Stripe)
      → Business Bank Account (verified current account in the company's name)
```

Key rules in real life:
- **Never** send customer payments to a student's or developer's personal bank account or personal UPI ID.
- The website **never** stores raw card numbers or CVVs — the payment gateway handles checkout securely and returns a signed webhook confirmation.
- Refunds are issued back through the same payment gateway to the customer's original payment method, never by manual cash screenshots.

---

## Why This Project Uses Simulated Payments

- It is a college/academic project and demo application.
- Handling real money requires a registered business entity, KYC verification, GST/tax setup, bank settlement accounts, payment gateway merchant approval, and strict legal refund handling.
- Simulated payments let you demonstrate the **entire real-world workflow** (waiting list → 20% advance lock → 48-hour timeout release → 80% completion invoice → pre-event refund note) with zero financial or security risk.

---

## How AWS SNS Would Send Payment Notifications Tomorrow

Right now, notifications (booking created, photographer assigned, advance recorded, advance missed, completed, cancelled) are logged locally inside the server's notification log so everything runs offline with zero external accounts.

When you move to **AWS**, the notification step swaps to **Amazon SNS + AWS Lambda**:
- `server/notifier.js` publishes each event (for example, `advance-recorded`, `confirmed`, `advance-missed`, `cancelled`) to an **SNS topic**.
- **Amazon SNS** delivers emails/SMS alerts or triggers a small **AWS Lambda** function that formats branded receipts (using Amazon SES for email or a messaging provider for SMS/WhatsApp).
- Because all events already pass through `server/notifier.js`, your booking logic stays the same.
