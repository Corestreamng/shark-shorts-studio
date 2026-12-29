# Android app

`npm run release:cpanel -- https://your-domain` and `npm run release:vps -- https://your-domain` both build the **hosted** Android app pointed at your service (`SAAS_API`):

- `dist/shark-shorts-<version>.apk` for direct download (also bundled inside the cPanel and VPS releases at `/apk/shark-shorts.apk`, so `/download` serves it straight from your site with zero extra upload)
- `dist/shark-shorts-<version>.aab` for the Google Play Store

Its package ID is `com.corestreamng.sharkshorts.cloud`, separate from the self-host app, whose `.apk` comes with a [self-host release](RELEASE-SELFHOST.md). Both can use the same signing key.

## Moving from cPanel to VPS

The APK only knows your domain (`https://your-domain`). When you move the hosted backend from cPanel to a VPS and keep the same domain (see [MOVING.md](MOVING.md)), every installed Android app keeps working with no rebuild or reinstall.

## Build just the hosted APK

```bash
bash scripts/build-saas.sh https://your-domain apk
```

The signed file is written to `app/build/app/outputs/flutter-apk/app-release.apk`.

## Once

- **Signing key.** `keytool -genkey -v -keystore release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias shorts-studio`, then `app/android/key.properties` with `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. Both are ignored by git. Keep copies: without the key you cannot update the app.
- **Website download link.** After uploading `shark-shorts-<version>.apk` to GitHub Releases, check Admin → Site → Content → **Android APK download page** (defaults to `https://github.com/Corestreamng/shark-shorts-studio/releases/latest`).
- **Play Console.** A new personal account must first run a closed test with 12 testers for 14 days. The store asks for: privacy policy `https://your-domain/privacy`, account deletion address `https://your-domain/delete-account`, the data safety form (email, name, what people write and upload; AI keys are stored encrypted), and screenshots.

## Prices

Google does not allow an app to send people elsewhere to pay for digital plans. The Android app therefore shows the customer's plan and what is left, and no prices or links to buy. Customers subscribe on the website and the app follows.

Selling inside the app needs products in Play Console, a service account key and product IDs in admin > Payment settings, and a purchase button in the app. The server side is built and tested; the button is not (see [ROADMAP.md](ROADMAP.md)).

## Old versions

Admin > Content > "Oldest app version that still works". Older apps then ask to be updated. Leave it empty unless a server change really breaks them.
