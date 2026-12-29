# Plans and payments

## How it works

- **Two families.** "With our AI" includes AI writing up to a limit. "With your own AI" has no writing limit; the customer pays their AI company.
- **Limits per plan:** videos a month, tokens a month, length, saved videos, storage, days a video is kept, our mark, place in the queue.
- **What counts as a video:** a finished one. The same video can be made again 5 times before it counts again. Failures on our side never count.
- **Months** run from the day the customer subscribed (free: signed up), not from the 1st.
- **Extra** videos and tokens from packs or gifts are used after the plan's own, and do not run out at the end of the month.
- The server decides who has paid by asking the provider. The app is never believed.

## Switch on payments

1. Admin > Payment settings: paste the Paystack **test** keys, and the webhook address shown there into the Paystack dashboard.
2. Admin > Plans: set prices and switch the paid plans on. They come switched off and without prices.
3. Buy each plan with a [Paystack test card](https://paystack.com/docs/payments/test-payments/). Refund one. Cancel one.
4. Paste the live keys and choose Live. Buy the cheapest plan with a real card and refund it.

Dollars need international payments switched on by Paystack for your business account.

## What happens when

| Event | Result |
|---|---|
| Change between our AI and their own | plan and AI change together. Unused days come off the new price; if more is left than it costs, the change waits for the end of the paid period. A failed payment changes nothing |
| To their own AI | the key is tested first |
| To our AI | the saved key is deleted when the change happens |
| Upgrade | starts now; the customer pays the difference for the days left |
| Downgrade | at the end of the paid period |
| Cancel | works until the end of the paid period, then free. Saved videos stay |
| Card fails on renewal | tried again over 7 days, with emails; then free |
| Refund (admin > Payments) | the money goes back and the plan ends |
| Paid by bank transfer or without a reusable card | works for the period, does not renew by itself; the customer is told |

Renewals run from the worker (cron on cPanel, `jobs` in Docker). If the worker stops, nobody is charged.

## Setting prices

Make 20 ordinary videos, then read the real cost per video in admin > Tokens. A starting rule: price at least 3 times the AI cost if a customer uses *all* of the plan, plus the payment fee.

## Add a provider, such as Stripe

1. Write `saas/src/Pay/Stripe.php` implementing `Pay/Provider.php` (`Paystack.php` is the example).
2. Add it to `Billing::PROVIDERS` with its currencies.
3. Copy the payment part of `saas/tests/e2e.php` and give `tests/fake.php` its answers.

Plans, limits, receipts, admin and the app need no change.
