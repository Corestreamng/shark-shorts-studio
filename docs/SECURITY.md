# Security

## The main risk, and why sign-ups need approval

For many looks, the AI writes small programs that draw the scenes, and Chrome runs them. A text filter refuses anything suspicious, but someone who steers the AI on purpose might get past it.

- **On shared cPanel hosting** that program runs as your hosting user, who can read `.env` and every customer's files. Nothing on shared hosting can fully prevent this. **Keep approval on, and let in people you have a reason to trust.**
- **With Docker** the renderer has no secrets, no database, no internet, and only one project's files; the job's program runs as another user than the one that fetched it. Open sign-ups belong there.

## What is protected

| | How |
|---|---|
| Passwords | Argon2 or bcrypt hashes, never readable |
| Customers' AI keys, payment keys, saved cards' codes | encrypted with `APP_KEY`. Card numbers never reach us |
| Sessions | random, stored as hashes; admin has its own, 12 hours, with a second code |
| Links to videos | signed for one file, for a short time |
| Payments | confirmed with the provider; amount, currency and reference must match; signed messages only |
| Renderer connection | signed with `WORKER_KEY`, each job has its own pass |
| Admin changes | written to the activity log |
| Guessing | limits on sign-in, sign-up, keys, support and checkout |

## Your part

- `chmod 600 saas/.env`. Never send it by email or chat.
- A key was seen by someone else: make a new one at the provider, paste it in admin, then delete the old one.
- `APP_KEY` was seen: customers' saved keys must be considered known. Change it, tell customers to replace their keys, and paste your own payment and AI keys again.
- Update at least monthly for fixes in PHP packages, Node packages and Chrome.

## Personal data

We hold: name, email, what people write and upload, their videos, payments. Deleting an account removes all but payment records, which stay for the books without the link to the person's work. Text goes to the AI company named in admin > AI, or the customer's own. The legal pages in `saas/views` are **drafts for a lawyer to check** against Nigeria's NDPA, the GDPR and consumer law.

## Report a problem

Privately, through the repository's Security tab.
