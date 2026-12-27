# Settings files

Each product has one example file. Every setting is explained in it; copy it, fill it in, and never commit the copy.

| You run | Copy | To | Must be filled in |
|---|---|---|---|
| Your own studio, from source | `.env.example` | `.env` | nothing. Keys can also be typed in the app |
| Your own studio, desktop app | not needed | | set everything in the app |
| Your own studio, Docker | not needed: use `-e NAME=value`, or Settings in the app | | `STUDIO_TOKEN` |
| The service on cPanel | `saas/.env.example` | `saas/.env` (`install.sh` does it) | database, mailbox, `ALLOWED_EMAILS` |
| The service with Docker or Coolify | `saas/docker/.env.example` | `saas/docker/.env`, or Coolify > Environment variables | `APP_URL`, `APP_KEY`, `WORKER_KEY`, `DB_PASS`, `MAIL_HOST` and the mailbox, `ALLOWED_EMAILS` |

A test (`tests/docs.test.ts`) fails when the code reads a setting that its example file does not name.

## What wins

- **Studio:** a real environment variable, then `.env`, then `config/studio.local.json` (what you choose in the app), then `config/studio.json`.
- **Service:** a real environment variable or `saas/.env`, then `saas/profiles/<HOSTING_PROFILE>.env`. AI keys typed in admin win over `SERVER_*_API_KEY`.

## Set in admin, not in a file

Plans, prices, limits, Paystack keys and shop IDs, the AI used for customers, who may sign up, page texts. See [ADMIN.md](ADMIN.md) and [BILLING.md](BILLING.md).

## Never lose

`APP_KEY` of the service: saved keys cannot be read without it. The Android signing key: without it you cannot update the app.

## Other files with settings

| File | What |
|---|---|
| `config/studio.json` | the defaults of the studio; do not edit for yourself |
| `config/studio.local.json` | your choices; `config/studio.local.example.json` shows the form |
| `saas/profiles/cpanel.env`, `vps.env` | limits per kind of hosting |
| `app/android/key.properties` | Android signing, see [ANDROID.md](ANDROID.md) |
