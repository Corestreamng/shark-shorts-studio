# Run the service with Docker or Coolify

Four containers from `saas/docker/compose.yml`: `web` (site, API, admin), `jobs` (renewals, clean-up, backups), `renderer` (makes videos, cut off from the internet and from your secrets), `db` (MySQL 8).

**Size:** 4 cores, 8 GB of memory and 80 GB of disk is a sensible start for one renderer.

## Coolify

1. Push the version you want to GitHub: Coolify builds what is there, not what is on your computer. Then New resource > Docker Compose, from the Git repository, branch `main`. Compose file: `saas/docker/compose.yml`.
2. Environment variables: copy the names from `saas/docker/.env.example` and fill them in. Each line there says how to make its value.
3. Set your domain on the `web` service, port 80. Coolify arranges HTTPS.
4. Deploy. The first build takes a while: it includes the voice, the looks, Chrome and the web app.
5. Sign up, confirm the email, then in the `web` container's terminal: `gosu www-data php saas/bin/make-admin.php you@example.com`

**Updates:** press Deploy. Before a new version changes the database, `web` saves a copy in `/data/backups/updates`. A video being made is allowed to finish (up to 20 minutes).

**Going back:** redeploy the earlier version in Coolify. If the newer one had changed the database, also put the copy back: `gosu www-data php saas/bin/restore.php /data/backups/updates/before-....sql.gz --replace-everything`. This loses what happened in between.

## Ready-made images

With Docker on your computer:

```bash
npm run release:vps -- https://your-domain                      # tests, builds both images, makes a real video in them
npm run release:vps -- https://your-domain --image ghcr.io/you/shorts --push
```

The first command also builds the signed hosted Android app (`dist/shark-shorts-<version>.aab` and `dist/shark-shorts-<version>.apk`) and bundles the APK into the `web` image at `/apk/shark-shorts.apk`; add `--no-android` without a signing key. When Coolify builds directly from GitHub without a prebuilt APK, `/download` falls back to the GitHub Releases link in **Admin → Site → Content**. On every version tag, `.github/workflows/saas-desktop.yml` also publishes cloud builds for every platform (`shark-shorts-cloud-{web,android,windows,macos,linux}*`) alongside the self-host builds on GitHub Releases. For `--push`, sign in to the registry first (`docker login ghcr.io`).

Then set `IMAGE` and `TAG` in the environment, and the server downloads instead of building.

## Without Coolify

```bash
cp saas/docker/.env.example saas/docker/.env    # fill it in
docker compose -f saas/docker/compose.yml --env-file saas/docker/.env up -d --build
```

Put a proxy with HTTPS in front of `web`, for example Caddy.

## Go live checklist

1. Confirm `/health` reports `"worker":true` and **Admin → AI → Voices** lists and plays the Kokoro voices (the `web` container reads them from `/opt/studio-data`).
2. In **Admin → Money → Payment settings**, add Paystack keys and set the webhook URL in Paystack.
3. In **Admin → Money → Plans**, set prices and turn on the paid plans (they start switched off).
4. In **Admin → Site → Content**, once mail, payments and the isolated renderer are tested, switch **Approval** off so new buyers get in right away instead of waiting a day.
5. Set `S3_*` for off-server nightly database backups, and verify a test sign-up, voice preview, checkout, and video end to end.

## More videos at once

Raise `RENDERERS` on the same server (2 cores and 3 to 4 GB each). Your backups need `files` and `database`, the two volumes; `S3_*` sends the nightly database copy to another place.
