# Move from cPanel to a VPS

You can rehearse this as often as you like. The old service keeps running until the last step.

## Rehearse

1. Set up the new server with [RELEASE-VPS.md](RELEASE-VPS.md) on a temporary domain. **Use the `APP_KEY` from the old `saas/.env`**; without it, saved keys cannot be read. Do not sign up there: the import wants an empty service.
2. On the old server: `bash ~/shorts-studio/saas/move-export.sh`
   This makes one `.tar` in your home folder with the database, customer files and settings. It holds private data and keys.
3. Copy the `.tar` and `.tar.sha256` to the new server: `scp studio-move-* you@new-server:`
4. On the new server, in the folder with `compose.yml` (in Coolify, use `docker cp` with the web container's name and its Terminal tab):
   ```bash
   docker compose cp studio-move-X.tar web:/data/ && docker compose cp studio-move-X.tar.sha256 web:/data/
   docker compose exec web bash saas/move-import.sh /data/studio-move-X.tar
   ```
   It compares every table's row count and every file's checksum. It says "Everything arrived" or names what is missing.
5. Sign in on the temporary domain. Open a video, check **Admin → AI → Voices**, make a video, and look at admin.

## Move

1. The day before, lower the domain's DNS time (TTL) to 5 minutes.
2. Old server: `bash ~/shorts-studio/saas/move-export.sh --final`. This pauses the service, so nothing is lost in between. Changed your mind: `rm ~/shorts-studio/saas/storage/maintenance`
3. Copy and import again, now with `--replace` at the end of the import command, because the rehearsal left customers there.
4. Set `APP_URL` on the new server to the real domain and redeploy.
5. Point the domain at the new server.
6. Remove the cron job on the old server, so it does not charge renewals a second time.
7. Check: sign in, make a video, `/status`, and in the Paystack dashboard that messages arrive (the address does not change).
8. Delete the `.tar` files on both servers. Keep the old installation for two weeks.

The Android app (and later the iOS app) keeps working: it knows only the domain.
