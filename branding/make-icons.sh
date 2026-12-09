#!/bin/sh
# Regenerate every app icon from branding/logo.svg (+ logo-maskable.svg). Needs Inkscape.
# To rebrand: replace the two SVGs (keep a 512x512 viewBox; the maskable one keeps art inside the central 80%), run this.
set -e
cd "$(dirname "$0")"
A=../app; R=$A/android/app/src/main/res
r() { inkscape "$1" --export-type=png --export-width="$2" --export-filename="$3" >/dev/null 2>&1; }
r logo.svg 192 $A/web/icons/Icon-192.png; r logo.svg 512 $A/web/icons/Icon-512.png
r logo-maskable.svg 192 $A/web/icons/Icon-maskable-192.png; r logo-maskable.svg 512 $A/web/icons/Icon-maskable-512.png
r logo.svg 32 $A/web/favicon.png
for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do r logo.svg "${pair#*:}" "$R/mipmap-${pair%%:*}/ic_launcher.png"; done
mkdir -p $A/assets/brand && r logo.svg 256 $A/assets/brand/logo.png
echo "icons regenerated"
