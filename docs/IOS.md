# iOS app plan

The Flutter app and hosted backend are already designed so an iOS release can follow once you have a Mac (with Xcode) and an Apple Developer account. Until then, iPhone, iPad and Mac users get a guided **PWA install** on `/download` (Share → **Add to Home Screen** in iOS Safari, **File → Add to Dock** in macOS Safari, and one-click install on Chromium browsers).

## Already ready in this repo

- **Single Flutter codebase:** `app/` supports iOS targets with the same `SAAS_API=https://your-domain` build flag and `kIsWeb` store-safe billing gate (no prices or external payment links inside mobile apps).
- **Backend App Store support:** `saas/src/Pay/Store.php` and Admin → Payment settings already include `apple_enabled`, `apple_bundle`, `apple_issuer`, and `apple_key_id`.
- **Website download slot:** Admin → Site → Content includes **iPhone and iPad App Store link** (`ios_app_url`). While empty, `/download` shows the Safari option; once filled in, it shows the App Store button.
- **Same domain migration:** moving from cPanel to a VPS on the same domain needs no iOS app rebuild.

## Needed once you have a Mac and Apple Developer account

1. **Bundle ID & signing:** create an App ID (for example `com.corestreamng.sharkshorts.cloud`), enable signing in Xcode (`app/ios/Runner.xcworkspace`), and keep the signing certificate / App Store Connect API key backed up.
2. **Sign in with Google / Sign in with Apple:**
   - Register the custom URL scheme `sharkshorts://auth` in `ios/Runner/Info.plist` (or Universal Links via `/.well-known/apple-app-site-association` on your domain).
   - Apple requires **Sign in with Apple** if third-party sign-in (Google) is offered. Add it alongside Google before App Review.
3. **Privacy & App Review requirements:**
   - Privacy policy: `https://your-domain/privacy`
   - Account deletion (already built in Settings → Account and `/delete-account`)
   - App Privacy labels matching email, name, scripts, and uploaded media (AI keys stay encrypted server-side).
   - Note: just like Android, iOS cannot link to external checkout for digital plans. Either ship as a reader/companion app for existing accounts or wire the StoreKit purchase button to the existing `Store.php` backend (see [ROADMAP.md](ROADMAP.md)).
4. **Build & TestFlight:**
   ```bash
   cd app
   SHARK_SAAS=1 flutter build ipa --release --dart-define=SAAS_API=https://your-domain
   ```
   Upload via Xcode Organizer or Transporter, test on a real iPhone through TestFlight, verify voice preview, video playback, background return, and sign-in, then submit for App Review.
5. **CI (optional later):** add an `ios` job in `.github/workflows/release.yml` using `macos-latest` with App Store Connect API key secrets.
