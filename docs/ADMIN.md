# Admin guide

`https://your-domain/admin`. It has its own sign-in, separate from the app, and lasts 12 hours. **First thing: My sign-in > turn on the code from an authenticator app.** Lost the phone: `php saas/bin/make-admin.php you@example.com --reset-code` on the server.

The menu has six groups. Every list pages, searches and filters. On a phone the groups run along the top, with the current group's pages under them.

| Group | Page | For |
|---|---|---|
| Today | Today | what needs you (approvals, unanswered messages, failed videos, overdue payments, refused keys, a stopped worker), then the queue, money split by our AI and own AI, and the steps from sign-up to paying |
| Customers | Customers | filter by AI, plan and state. One page per person: plan, use, AI and whether their key works (never the key), every change of AI, payments, jobs, notes; give extra videos or AI writing, give a plan, suspend |
| | Approvals | let new people in or decline; both send an email |
| | Support | messages from the app and the website; answers show in the app and go by email. From the app, the last steps of the video come along |
| | Jobs | what is being made, waiting or failed, with logs. Failures are grouped by cause, and one button starts a whole group again |
| Money | Payments | every payment and refunds |
| | Plans | limits and prices per currency, packs |
| | Coupons | percent off the first payment |
| | Payment settings | Paystack keys and test or live, Google Play, App Store |
| AI | AI | which AI writes, its key, the monthly cap and price per million tokens |
| | Voices | which voices customers are offered, hear any of them, install or remove voices and the sound pack |
| | Tokens | AI use per customer, day and model, with cost; download |
| Site | Content | texts, announcement (with a preview), legal pages, hidden looks, oldest app version, approval on or off |
| | Emails | the wording of every email, with a preview before saving |
| Team | Staff | add people as administrator or support |
| | My sign-in | the second step, and sign out |
| | Activity log | who changed what |

**Support staff** see Today (without money), Approvals, Customers, Support and Jobs. They cannot see payments, keys or settings.

## Voices

Customers choose among the voices ticked on **AI > Voices**, try each one on their own words, and set the speed, the pause between sentences and the beat after each scene. Untick a voice to stop offering it; videos already made keep theirs.

Installing downloads large files, so the worker does it within a minute, one at a time. Reload the page to see how it went. The Kokoro voice model is about 330 MB (there is a half-size one). Piper voices are extra and smaller; **each has its own licence**, so read its model card on huggingface.co/rhasspy/piper-voices before offering it for videos people earn from. If videos are made on another machine (`RENDER_MODE`), that machine needs the same voices.

Paid voices (ElevenLabs) are not part of the hosted service.

## Each day

Open **Today** and clear the list. Approvals are promised within one working day.

You also get an email when: someone waits for approval, a support message arrives, the queue is stuck for 15 minutes, many jobs fail, our AI reaches its cap, a payment does not match, or a backup fails. Set the address in Content.

## Each month

- Compare AI cost with income in Tokens. A plan whose customers cost more than half its price needs a higher price or a lower limit.
- Open the newest backup once (see [OPERATIONS.md](OPERATIONS.md)). A backup nobody has tried is a hope.
