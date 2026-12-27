# Release the self-host studio

One tag on GitHub builds and publishes everything people install themselves:

| Made | For |
|---|---|
| `.deb`, `.rpm`, `.AppImage`, `.tar.gz` (x64 and arm64) | Linux |
| `.dmg` (Apple silicon and Intel) | macOS |
| `.msi` | Windows |
| `shark-shorts-studio.apk` | Android, connects to a running studio |
| `shark-shorts-studio-web.tar.gz` | the web app that `npm run setup` downloads |
| `ghcr.io/corestreamng/shark-shorts-studio:<version>` and `:latest` | Docker (amd64 and arm64), see [SERVER.md](SERVER.md) |
| `SHA256SUMS.txt` | checking downloads |

Releases are published on [Corestreamng/shark-shorts-studio](https://github.com/Corestreamng/shark-shorts-studio), the `homepage` in `package.json`.

## Steps

1. Merge your work to `main`, with the new version set: `npm run set-version -- 0.6.0`, then commit.
2. ```bash
   npm run release:selfhost
   ```
   It checks that you are on `main` with everything committed, that this version is not published yet, and runs the engine and app tests. Then it makes the tag on your computer and prints the command that publishes it.
3. Run that command: `git push corestreamng main v0.6.0`. **This is the moment it becomes public.**
4. Watch GitHub > Actions > Release. Afterwards *Release verify* installs the result on clean Linux, macOS and Windows machines, following the README, and makes a video. Both must be green.

**It failed half way:** fix it, then Actions > Release > Run workflow with the same tag to publish again. If the code had to change, use the next version number instead of moving the tag.

**Going back:** a bad release stays reachable for people who have it. Mark it as a pre-release on GitHub, so that "latest" is the one before, and publish a fixed version. The Docker `:latest` changes only with the next release; tell people to use the earlier version number until then.

## Once: signing the APK

In the repository's Settings > Secrets and variables > Actions:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | the password of the keystore and of the key, which must be the same |

The key's alias must be `shorts-studio`. Without these secrets the APK is signed with a throwaway key and phones cannot update it in place. [ANDROID.md](ANDROID.md) shows how to make the key.

The desktop installers are not signed yet, so macOS and Windows show a warning the first time.

## Build one on your own computer

Needs Flutter 3.41.6 and Node 22.19+. Installers can only be made on the system they are for.

```bash
npm ci
(cd app && flutter pub get && flutter build web --release --no-web-resources-cdn && flutter build linux --release)
node scripts/bundle.ts --target linux-x64 --out dist-stage/linux-x64
bash scripts/package-linux.sh dist-stage/linux-x64 dist-desktop "$(node -p 'require("./package.json").version')" x64
```

- macOS: `flutter build macos`, `--target darwin-arm64` (or `darwin-x64`), `scripts/package-macos.sh dist-stage/darwin-arm64 dist-desktop <version> arm64`.
- Windows: `flutter build windows`, `--target win32-x64`, `scripts/package-windows.ps1` (needs WiX 5). The exact commands are in [release.yml](../.github/workflows/release.yml).
- APK: `cd app && flutter build apk --release`. The file is `app/build/app/outputs/flutter-apk/app-release.apk`.
- Docker: `docker build -t shark-shorts-studio .`
