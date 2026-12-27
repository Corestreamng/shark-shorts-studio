# Running it and fixing it

On cPanel, commands run in Terminal from `~/shorts-studio`. In Docker, run them in the `web` container with `gosu www-data` in front.

## Is it healthy?

- `https://your-domain/status` for people, `/health` for monitoring tools (`worker` must be `true`).
- `php saas/bin/health.php` checks PHP, database, storage, engine and Chrome, and names what is wrong.

## Something is wrong

| What you see | Look at | Usually |
|---|---|---|
| Jobs wait and nothing starts | admin > Jobs; `saas/storage/worker.log`; `ls saas/storage/maintenance` | the cron job is missing, or an update was stopped half way: delete `maintenance` |
| "Our video maker ran out of room" | cPanel > Resource Usage | the thread or memory limit. Keep `HOSTING_PROFILE=cpanel` and remove changes to its values |
| "Our AI is very busy" | admin > AI | the AI company's limit. Turn on paid billing there, or choose another model |
| AI stopped for everyone | admin > AI | the monthly cap was reached. Raise it if income covers it |
| Videos are silent | `bash saas/setup-voice.sh` | the voice did not install |
| Chrome does not start | `bash saas/setup-chrome.sh` | a library is missing after a server update; delete `~/chrome-libs` and run it again |
| Emails do not arrive | `MAIL_*` in `.env`; the spam folder | wrong mailbox password, or no SPF and DKIM (cPanel > Email Deliverability) |
| Paid, but the plan did not open | admin > Payments > check again | the webhook address is not set in Paystack. It also corrects itself within minutes |
| Blank page or error 500 | cPanel > Errors | the PHP version of the domain is below 8.1 |
| Everything says "updating" | `saas/storage/maintenance` | see the first line |

## Backups

Every night the database is copied to `saas/storage/backups` (7 kept) and, when `S3_*` is set, to storage elsewhere. **Customer files and `.env` are not in it.** Copy `saas/storage/users` with cPanel's backup or the VPS provider's, and keep `.env` in a password manager.

Try a backup without touching the real database: create an empty second database, put its name in a copy of `.env` in another folder, and run
`ENV_DIR=/that/folder php saas/bin/restore.php saas/storage/backups/FILE.sql.gz --replace-everything`.

## Tests

```bash
npm test                # engine
npm run test:saas       # website, payments, stores, backups, moving, updating, remote renderer, wording
(cd app && flutter test)
saas/tests/run.sh demo  # a website with made-up data, to look at
```

`test:saas` starts its own throwaway MySQL. It needs `mysql-server`, PHP 8.1+, Composer and ffmpeg.
