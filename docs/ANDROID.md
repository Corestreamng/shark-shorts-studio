# Android app

`npm run release:cpanel` and `release:vps` both write `dist/shark-shorts-<version>.aab`. Its name in the store is `com.corestreamng.sharkshorts.cloud`, separate from the self-host app, whose `.apk` comes with a [self-host release](RELEASE-SELFHOST.md). Both can use the same signing key.

## Once

- **Signing key.** `keytool -genkey -v -keystore release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias shorts-studio`, then `app/android/key.properties` with `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. Both are ignored by git. Keep copies: without the key you cannot update the app.
- **Play Console.** A new personal account must first run a closed test with 12 testers for 14 days. The store asks for: privacy policy `https://your-domain/privacy`, account deletion address `https://your-domain/delete-account`, the data safety form (email, name, what people write and upload; AI keys are stored encrypted), and screenshots.

## Prices

Google does not allow an app to send people elsewhere to pay for digital plans. The Android app therefore shows the customer's plan and what is left, and no prices or links to buy. Customers subscribe on the website and the app follows.

Selling inside the app needs products in Play Console, a service account key and product IDs in admin > Payment settings, and a purchase button in the app. The server side is built and tested; the button is not (see [ROADMAP.md](ROADMAP.md)).

## Old versions

Admin > Content > "Oldest app version that still works". Older apps then ask to be updated. Leave it empty unless a server change really breaks them.
