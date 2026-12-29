# Release to cPanel

Every release is one command on your computer and one on the server.

## 1. On your computer

```bash
npm run release:cpanel -- https://your-domain
```

It runs all tests, builds the web app and the signed Android app, and writes to `dist/`:

- `shorts-studio-<version>-cpanel.tar.gz` for the server (includes the built web app at `saas/public/app` and, when signed, the hosted Android APK at `saas/public/apk/shark-shorts.apk` plus `version.json`) and a `.sha256` file
- `shark-shorts-<version>.apk` for direct download or GitHub Releases (pointed at `https://your-domain`)
- `shark-shorts-<version>.aab` for the Play Store (pointed at `https://your-domain`)

Lightweight **hosted (cloud) builds** for every platform (`shark-shorts-cloud-web.tar.gz`, `shark-shorts-cloud-android.{apk,aab}`, `shark-shorts-cloud-windows-x64.zip`, `shark-shorts-cloud-macos-{arm64,x64}.dmg`, `shark-shorts-cloud-linux-{x64,arm64}.tar.gz`) are also built automatically by `.github/workflows/saas-desktop.yml` on every version tag (no engine bundled) and published alongside the self-host builds on GitHub Releases. `/download` links to them via **Admin → Site → Content → Desktop apps release link** (and serves the bundled `/apk/shark-shorts.apk` directly when present).

It stops if a test fails, if you have changes that are not committed, or if `package.json` and `app/pubspec.yaml` name different versions. No signing key on this computer: add `--no-android`.

**New version number:** `npm run set-version -- 0.6.0` changes it everywhere, the Play Store's build number too. Commit it before releasing.

## 2. On the server

Upload the `.tar.gz` and the `.sha256` file to your home folder. (cPanel's virus scanner refuses the same files in a `.zip`.) In Terminal:

```bash
tar -xzf ~/shorts-studio-0.5.0-cpanel.tar.gz saas/update.sh -O > ~/update.sh && bash ~/update.sh ~/shorts-studio-0.5.0-cpanel.tar.gz
```

The update:

1. checks the file and prepares new packages while the service keeps running;
2. pauses new work and waits for a video being made (up to 25 minutes);
3. copies the database and the code to `saas/storage/backups/updates`;
4. installs, updates the database, and checks the PHP, database, engine, Chrome and website;
5. **puts everything back by itself if any of that fails.**

It never changes `saas/.env`, customer files or the cron job. The last 5 copies are kept.

**Undo an update later:** `bash ~/shorts-studio/saas/update.sh --rollback`. This also puts the *database* back, so sign-ups and payments since the update are lost from it. Use it only right after an update.

## First install

1. `bash check-host.sh` on the server. The lines under PHP and Renderer should say OK. Without root access, `bash saas/setup-chrome.sh` puts Chrome's missing libraries in your home folder.
2. Unpack the release into `~/shorts-studio`, not inside `public_html`: `mkdir ~/shorts-studio && tar -xzf ~/shorts-studio-...-cpanel.tar.gz -C ~/shorts-studio`
3. In cPanel create a MySQL database with a user, and a mailbox.
4. `APP_URL=https://your-domain bash ~/shorts-studio/saas/install.sh` creates `saas/.env` ([SETTINGS.md](SETTINGS.md)). Fill in the database, the mailbox and `ALLOWED_EMAILS` (your address), then run it again.
5. Point the domain's document root at `shorts-studio/saas/public` and turn on HTTPS.
6. Add the cron job that `install.sh` prints, every minute.
7. Sign up in the app, confirm the email, then `php ~/shorts-studio/saas/bin/make-admin.php you@example.com`. Admin is at `/admin`.
8. **Save a copy of `saas/.env` somewhere safe.** Without its `APP_KEY`, saved AI keys and payment keys cannot be read.

Google sign-in: Google Cloud console > Credentials > OAuth client, type Web application, redirect address `https://your-domain/auth/google/callback`. Put the ID and secret in `.env`. `APP_RETURN_URLS` must list `https://your-domain/app/` and `sharkshorts://auth`.

## Why this setup is special

Shared hosting allows about 100 threads for the whole account and does not run programs from `/tmp`. `saas/profiles/cpanel.env` holds the settings that work inside that: one video at a time, one Chrome, pictures first and encoding after. Continuous integration makes real videos inside the same limits on AlmaLinux 8, so a change that breaks cPanel is caught before release. Do not raise these numbers without that test.
