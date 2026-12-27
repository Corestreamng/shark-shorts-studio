# Admin guide

`https://your-domain/admin`. It has its own sign-in, separate from the app, and lasts 12 hours. **First thing: My sign-in > turn on the code from an authenticator app.** Lost the phone: `php saas/bin/make-admin.php you@example.com --reset-code` on the server.

| Page | For |
|---|---|
| Overview | income, sign-ups, active customers, queue, failures, AI cost against income |
| Approvals | let new people in or decline; both send an email |
| Customers | one page per person: plan, use, projects, payments, notes; give extra videos or AI writing, change plan, suspend |
| Support | messages from the app and the website; answers go by email. From the app, the last steps of the project come along |
| Jobs | what is being made, waiting or failed, with logs; cancel or start again |
| Payments | every payment, refunds, download |
| Plans | limits and prices per currency, packs |
| Coupons | percent off the first payment |
| Tokens | AI use per customer, day and model, with cost; download |
| Payment settings | Paystack keys and test or live, Google Play, App Store |
| AI | which AI writes, its key, the monthly cap and price per million tokens |
| Content | texts, announcement, legal pages, hidden looks, oldest app version, approval on or off |
| Emails | the wording of every email |
| Staff | add people as administrator or support |
| Activity log | who changed what |

**Support staff** see Approvals, Customers, Support and Jobs. They cannot see payments, keys or settings.

## Each day

1. Approvals: usually within one working day, which is what the waiting email promises.
2. Support.
3. Overview: failures and AI cost.

You also get an email when: someone waits for approval, a support message arrives, the queue is stuck for 15 minutes, many jobs fail, our AI reaches its cap, a payment does not match, or a backup fails. Set the address in Content.

## Each month

- Compare AI cost with income in Tokens. A plan whose customers cost more than half its price needs a higher price or a lower limit.
- Open the newest backup once (see [OPERATIONS.md](OPERATIONS.md)). A backup nobody has tried is a hope.
