# Purchase and money flow — plain English

## How money works in this project today (simulated)

No real money moves anywhere in this college project. The flow is:

1. **Customer books** a photographer and package → booking goes on the
   **waiting list**. Amount due now: **₹0**.
2. **An admin assigns** a photographer → booking is **CONFIRMED** and a
   **20% advance** becomes due within **48 hours**.
3. **Customer clicks "Record advance (simulated — no real money)"** in
   My Bookings (an admin can also mark it received in the admin panel).
   The date is now **locked** for that photographer. If nobody records the
   advance in 48 hours, the photographer is released and the booking returns
   to the waiting list.
4. **After the event**, an admin marks the booking **COMPLETED**. The
   remaining **80% balance** is shown as due.
5. **Invoice**: the customer can open/print the invoice any time — it shows
   total, 20% advance, advance status, 80% balance, and amount due now.

Every money event (created, assigned, advance recorded, advance missed,
cancelled, rescheduled, completed) is written to the notification log in the
admin panel. That log is the simulated version of AWS SNS: tomorrow on AWS,
each event is published to an SNS topic and a Lambda function sends the
email/SMS. See DEPLOY.md.

## Where money would go in a real business

- The customer pays through a **payment gateway** such as **Razorpay** or
  **Stripe** (UPI, card, net-banking). The website never touches card details.
- The gateway settles the money into the **business bank account** linked to
  the gateway account — never into a personal account, and never into AWS.
  AWS only runs the website; it is not a bank.
- The gateway sends a **webhook** ("payment successful") to the backend,
  which then records the advance automatically — the same place where our
  simulated "Record advance" button writes today.
- Refunds on cancellation also go back through the gateway to the customer.

## Why simulated for this project

- It is a college capstone: no registered business, no gateway account, and
  taking real money from classmates would be wrong.
- The viva point is the **flow and the states** (waiting → confirmed →
  advance → locked → completed → invoice), which work end to end.
- Adding Razorpay/Stripe later means replacing one button with a checkout
  page plus a webhook — the booking logic does not change.
