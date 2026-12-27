# SaaS backend

PHP + MySQL backend for the hosted web and Android apps. The Node engine in the repository root does the rendering.
The self-host app is unchanged and does not need any of this.

## Read before opening sign-ups

The renderer runs scene graphics that the AI writes as JavaScript, in headless Chrome without an OS sandbox.
The only guard is a text filter. Someone who steers the AI on purpose could try to read other files of the
hosting account, including `.env` and other users' projects. Shared cPanel hosting cannot contain this.
So sign-ups are invite-only (`ALLOWED_EMAILS`). Before "Anyone", move rendering to a VPS or container that
holds no secrets and only the current user's files. That split is not built yet (see "Moving the renderer").

## Install on cPanel

1. `bash check-host.sh` on the server. Every line under PHP and Renderer should say OK.
   Chrome libraries missing and no root access: `bash setup-chrome.sh` puts them in your home folder and prints the
   `CHROME_PATH` to use.
2. Upload the repository to your home folder, outside `public_html` (for example `~/shorts-studio`).
3. In the repository root: `npm ci`. In `saas/`: `composer install --no-dev`.
4. Create a MySQL database and user, and a mailbox. `cp .env.example .env`, fill it in, `chmod 600 .env`.
5. `php bin/migrate.php`
6. Point the domain or subdomain's document root at `saas/public` and turn on HTTPS (AutoSSL).
7. Extra looks: `EXPLAINER_ROOT=<storage>/engine-data/explainer-video npm run explainer:setup`
   Local voice: `bash saas/setup-voice.sh` (on RHEL 8 it also adds espeak-ng to your home folder)
   (without a voice, videos are silent).
8. cPanel > Cron Jobs, every minute:
   `php ~/shorts-studio/saas/bin/worker.php >> ~/shorts-studio/saas/storage/worker.log 2>&1`
9. Build the web app on your own computer and upload `saas/public/app`:
   `scripts/build-saas.sh https://your-domain`
10. Sign up in the app with an allowed address, confirm the email, then `php bin/make-admin.php you@example.com`.
    The dashboard is at `https://your-domain/admin`.

## Google sign-in

Google Cloud console > APIs & Services > Credentials > OAuth client ID, type Web application.
Redirect URI: `https://your-domain/auth/google/callback`. Put the ID and secret in `.env`.
`APP_RETURN_URLS` must list the web app (`https://your-domain/app/`) and `sharkshorts://auth` (Android).

## Android / Play Store

- Signing key (once): `keytool -genkey -v -keystore upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`,
  then `app/android/key.properties` (git-ignored) as described in `app/android/app/build.gradle.kts`.
- `scripts/build-saas.sh https://your-domain android` produces the app bundle (`com.corestreamng.sharkshorts.cloud`,
  HTTPS only).
- Play Console needs: privacy policy `https://your-domain/privacy` (write it in admin > Content), account deletion
  address `https://your-domain/delete-account`, the data safety form (email, name, user content; AI keys stored
  encrypted), screenshots, and, for a new personal account, a closed test with 12 testers for 14 days.

## Backups

Back up the database, `saas/storage/users` and `.env` (losing `APP_KEY` means users must add their AI keys again).
Errors go to the PHP error log and `storage/worker.log`.

## Moving the renderer to a VPS

Not a setting yet. PHP runs the engine as a local program and reads its files from the same disk. Moving it
needs a small authenticated service on the VPS that receives the user's project files and returns the results.

## Test

Needs an empty throwaway database (every table in it is dropped):
`TEST_DB_PORT=3306 TEST_DB_NAME=sharktest TEST_DB_USER=t TEST_DB_PASS=testpass php tests/e2e.php`
