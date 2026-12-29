# Architecture

```
 customer's browser or phone            your site
        |                                   |
        |  /app  (Flutter web), Android     |  /  /pricing  /help ...
        v                                   v
 +-----------------------------------------------------------+
 |  Website and API: PHP 8.1+ (saas/)                         |
 |  accounts, plans, payments, limits, job queue, admin       |
 +-------+-----------------------+----------------------------+
         |                       |
      MySQL                 the engine: Node 22+ (src/)
                            script > voice > pictures > video > checks
```

- **The engine** (`src/`) makes the videos. It is the same program people install at home. It knows nothing about customers.
- **The website** (`saas/`) wraps it. It decides who may do what, starts the engine for one customer at a time in their own folder, and counts what was used.
- **The app** (`app/`, Flutter) is one code base. Built with `--dart-define=SAAS_API=https://your-domain` it is the hosted app (web, Android, and lightweight Windows/macOS/Linux desktop clients built by `.github/workflows/saas-desktop.yml`); built without, it is the self-host app.

## Where videos are made

| `RENDER_MODE` | Used on | How |
|---|---|---|
| `local` | cPanel | The cron job runs `saas/bin/worker.php` every minute; it takes a job and starts the engine on the same machine. |
| `remote` | Docker | `src/saas/worker.ts` runs in its own container. It asks the website for a job over a signed connection, gets only that project's files, and sends the results back. It has no secrets, no database and no internet. AI calls and web checks go through the website. |

`saas/profiles/cpanel.env` and `vps.env` hold the limits for each kind of hosting. `HOSTING_PROFILE` picks one; anything set in `.env` wins.

## One request, start to finish

1. The app calls `/api/...` with its session. `Gateway.php` allows only a list of known requests and checks the plan's limits first.

Every list (videos, storage, messages, receipts, devices and the admin lists) comes a page at a time; searching and filtering happen on the server. The video list is cut in `src/engine/list.ts`, so hosted and self-host behave the same. Asked without `page`, `/api/projects` still returns everything, for older apps.
2. Short work (opening a project, editing a line) runs the engine once and answers. `src/saas/call.ts` is the way in.
3. Long work becomes a row in `jobs`. The worker takes it, and the app asks for progress.
4. When it ends, `Worker::settle` records AI tokens and counts the video. Work that failed on our side is recorded for admin but not charged to the customer.

## The rules that keep results right

- `script.json` changes only through `commitScript` (`src/engine/history.ts`), so every version can be restored.
- A step is up to date only when the hashes of its inputs, saved in `manifest.json`, equal the current ones (`src/engine/graph.ts`).
- Limits live in one place, `saas/src/Plan.php`. Nothing else decides what a customer may do.
- Moving between our AI and a customer's own goes through `saas/src/Switching.php`; `Ai::apply` is the one place that changes which AI writes. A queued job keeps the AI it started with.
- Payment providers implement `saas/src/Pay/Provider.php`. Adding one does not touch plans, limits or the app. See [BILLING.md](BILLING.md).

## Folders of the service

| Path | What |
|---|---|
| `saas/public` | the web folder: `index.php`, `site/` (website files), `app/` (built web app and PWA), `apk/` (bundled hosted Android APK and `version.json`, never in git) |
| `saas/src` | the code |
| `saas/migrations` | database changes, applied in order by `bin/migrate.php` |
| `saas/storage` | customer files, backups, logs. Never in a release, never in git |
| `saas/tests` | `npm run test:saas` |
| `saas/docker` | images and Compose file |
