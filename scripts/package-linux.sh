#!/usr/bin/env bash
# Build Linux installers (.deb, .rpm, .AppImage, .tar.gz) from a staged bundle produced by scripts/bundle.ts.
# Usage: bash scripts/package-linux.sh <bundleDir> <outDir> <version> [x64|arm64]
set -euo pipefail

BUNDLE="$(cd "$1" && pwd)"
test -x "$BUNDLE/engine/runtime/node/bin/node" || { echo "Bundled engine runtime missing in $BUNDLE"; exit 1; }
OUT="$(mkdir -p "$2" && cd "$2" && pwd)"
VERSION="${3:-0.1.1}"
ARCH="${4:-x64}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ICON="$ROOT/app/web/icons/Icon-512.png"

case "$ARCH" in
  x64)   DEB_ARCH=amd64; RPM_ARCH=x86_64; AI_ARCH=x86_64 ;;
  arm64) DEB_ARCH=arm64; RPM_ARCH=aarch64; AI_ARCH=aarch64 ;;
  *) echo "Unsupported arch: $ARCH"; exit 1 ;;
esac

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# 1. Portable tar.gz
tar -C "$(dirname "$BUNDLE")" -czf "$OUT/shark-shorts-studio-linux-$ARCH.tar.gz" "$(basename "$BUNDLE")"
echo "✓ $OUT/shark-shorts-studio-linux-$ARCH.tar.gz"

DESKTOP_FILE="[Desktop Entry]
Type=Application
Name=Shark Shorts Studio
Comment=Script-to-video studio for explainers and shorts
Exec=shark-shorts-studio %U
Icon=shark-shorts-studio
Terminal=false
Categories=AudioVideo;Video;AudioVideoEditing;
"

# 2. .deb package
if command -v dpkg-deb >/dev/null 2>&1; then
  DEB="$WORK/deb"
  mkdir -p "$DEB/DEBIAN" "$DEB/opt/shark-shorts-studio" "$DEB/usr/bin" \
           "$DEB/usr/share/applications" "$DEB/usr/share/icons/hicolor/512x512/apps"
  cp -a "$BUNDLE/." "$DEB/opt/shark-shorts-studio/"
  ln -s /opt/shark-shorts-studio/shark_shorts_studio "$DEB/usr/bin/shark-shorts-studio"
  ln -s /opt/shark-shorts-studio/shark-shorts-studio-cli "$DEB/usr/bin/shark-shorts-studio-cli"
  printf '%s' "$DESKTOP_FILE" > "$DEB/usr/share/applications/shark-shorts-studio.desktop"
  cp "$ICON" "$DEB/usr/share/icons/hicolor/512x512/apps/shark-shorts-studio.png"
  cat > "$DEB/DEBIAN/control" <<EOF
Package: shark-shorts-studio
Version: $VERSION
Section: video
Priority: optional
Architecture: $DEB_ARCH
Depends: libgtk-3-0, libgl1, libstdc++6, libasound2 | libasound2t64, libpulse0, libdrm2, libgbm1, liblz4-1, liblzma5, libfribidi0, libwayland-client0, libx11-xcb1
Maintainer: walshak & Corestreamng <https://github.com/Corestreamng/shark-shorts-studio>
Description: Shark Shorts Studio — script-to-video studio for explainers and shorts
 Complete desktop app with bundled Node.js, FFmpeg, and local voice runtime.
EOF
  dpkg-deb -Zgzip -z4 --build --root-owner-group "$DEB" "$OUT/shark-shorts-studio-linux-$ARCH.deb"
  rm -rf "$DEB"
  echo "✓ $OUT/shark-shorts-studio-linux-$ARCH.deb"
else
  echo "! dpkg-deb not installed; skipping .deb"
fi

# 3. .rpm package
if command -v rpmbuild >/dev/null 2>&1; then
  RPMTOP="$WORK/rpm"
  mkdir -p "$RPMTOP"/{BUILD,RPMS,SOURCES,SPECS,SRPMS}
  cat > "$RPMTOP/SPECS/shark-shorts-studio.spec" <<EOF
%global _binaries_in_noarch_packages_terminate_build 0
%global debug_package %{nil}
%define _binary_payload w4.gzdio
AutoReqProv: no
Requires:       gtk3, alsa-lib, pulseaudio-libs, libdrm, mesa-libgbm, lz4-libs, xz-libs, fribidi, libwayland-client

Name:           shark-shorts-studio
Version:        ${VERSION//-/.}
Release:        1
Summary:        Shark Shorts Studio — script-to-video studio for explainers and shorts
License:        MIT
URL:            https://github.com/Corestreamng/shark-shorts-studio

%description
Complete desktop app with bundled Node.js, FFmpeg, and local voice runtime.

%install
mkdir -p %{buildroot}/opt/shark-shorts-studio %{buildroot}/usr/bin \
         %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/512x512/apps
cp -a "$BUNDLE/." %{buildroot}/opt/shark-shorts-studio/
ln -s /opt/shark-shorts-studio/shark_shorts_studio %{buildroot}/usr/bin/shark-shorts-studio
ln -s /opt/shark-shorts-studio/shark-shorts-studio-cli %{buildroot}/usr/bin/shark-shorts-studio-cli
cat > %{buildroot}/usr/share/applications/shark-shorts-studio.desktop <<'DESK'
$DESKTOP_FILE
DESK
cp "$ICON" %{buildroot}/usr/share/icons/hicolor/512x512/apps/shark-shorts-studio.png

%files
/opt/shark-shorts-studio
/usr/bin/shark-shorts-studio
/usr/bin/shark-shorts-studio-cli
/usr/share/applications/shark-shorts-studio.desktop
/usr/share/icons/hicolor/512x512/apps/shark-shorts-studio.png
EOF
  rpmbuild --define "_topdir $RPMTOP" --target "$RPM_ARCH" -bb "$RPMTOP/SPECS/shark-shorts-studio.spec" >/dev/null
  RPM_BUILT="$(find "$RPMTOP/RPMS" -name '*.rpm' | head -n 1)"
  cp "$RPM_BUILT" "$OUT/shark-shorts-studio-linux-$ARCH.rpm"
  rm -rf "$RPMTOP"
  echo "✓ $OUT/shark-shorts-studio-linux-$ARCH.rpm"
else
  echo "! rpmbuild not installed; skipping .rpm"
fi

# 4. .AppImage
APPDIR="$WORK/SharkShortsStudio.AppDir"
mkdir -p "$APPDIR"
cp -a "$BUNDLE/." "$APPDIR/"
cat > "$APPDIR/AppRun" <<'EOF'
#!/bin/sh
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ "${1:-}" = "--cli" ]; then
  shift
  exec "$HERE/shark-shorts-studio-cli" "$@"
fi
exec "$HERE/shark_shorts_studio" "$@"
EOF
chmod +x "$APPDIR/AppRun"
printf '%s' "$DESKTOP_FILE" | sed 's/Exec=shark-shorts-studio/Exec=shark_shorts_studio/' > "$APPDIR/shark-shorts-studio.desktop"
cp "$ICON" "$APPDIR/shark-shorts-studio.png"
cp "$ICON" "$APPDIR/.DirIcon"

AITOOL="${APPIMAGETOOL:-}"
if [ -z "$AITOOL" ]; then
  if command -v appimagetool >/dev/null 2>&1; then
    AITOOL="$(command -v appimagetool)"
  else
    CACHE_AI="$ROOT/.cache/bundle/appimagetool-$AI_ARCH.AppImage"
    mkdir -p "$(dirname "$CACHE_AI")"
    if [ ! -x "$CACHE_AI" ]; then
      echo "  downloading appimagetool-$AI_ARCH.AppImage…"
      curl -fsSL "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$AI_ARCH.AppImage" -o "$CACHE_AI"
      chmod +x "$CACHE_AI"
    fi
    AITOOL="$CACHE_AI"
  fi
fi
APPIMAGE_EXTRACT_AND_RUN=1 ARCH="$AI_ARCH" "$AITOOL" --no-appstream "$APPDIR" "$OUT/shark-shorts-studio-linux-$ARCH.AppImage"
rm -rf "$APPDIR"
echo "✓ $OUT/shark-shorts-studio-linux-$ARCH.AppImage"
