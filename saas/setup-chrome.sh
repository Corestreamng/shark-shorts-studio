#!/bin/bash
# Headless Chrome for a cPanel account without root (CloudLinux / RHEL 8 family, x86_64).
# Everything goes in your home folder: Chrome, the system libraries it lacks (from the official AlmaLinux 8
# repository) and a launcher, ~/chrome-headless. Safe to run again. To update the libraries,
# delete ~/chrome-libs first.
set -euo pipefail
LIBS="$HOME/chrome-libs"
CHROME="$HOME/chrome-headless-shell-linux64/chrome-headless-shell"
LAUNCH="$HOME/chrome-headless"
. "$(cd "$(dirname "$0")" && pwd)/rpm-home.sh"
for t in curl unzip ldd python3; do command -v "$t" >/dev/null || { echo "Missing tool: $t"; exit 1; }; done

if [ ! -x "$CHROME" ]; then
  echo "Downloading Chrome..."
  url=$(curl -fsS https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json | grep -o 'https://[^"]*linux64/chrome-headless-shell-linux64.zip' | head -1)
  curl -fL -o "$HOME/chs.zip" "$url"
  unzip -qo "$HOME/chs.zip" -d "$HOME" && rm "$HOME/chs.zip"
fi

package_for() {
  case "$1" in
    libatk-bridge-2.0.so.0) echo at-spi2-atk ;;   libatspi.so.0) echo at-spi2-core ;;
    libatk-1.0.so.0) echo atk ;;                  libgbm.so.1) echo mesa-libgbm ;;
    libwayland-server.so.0) echo libwayland-server ;; libwayland-client.so.0) echo libwayland-client ;;
    libdrm.so.2) echo libdrm ;;                   libxshmfence.so.1) echo libxshmfence ;;
    libxkbcommon.so.0) echo libxkbcommon ;;       libasound.so.2) echo alsa-lib ;;
    libXcomposite.so.1) echo libXcomposite ;;     libXdamage.so.1) echo libXdamage ;;
    libXfixes.so.3) echo libXfixes ;;             libXrandr.so.2) echo libXrandr ;;
    libXi.so.6) echo libXi ;;                     libXtst.so.6) echo libXtst ;;
    libcups.so.2) echo cups-libs ;;               libpango-1.0.so.0) echo pango ;;
    libcairo.so.2) echo cairo ;;                  libnss3.so|libsmime3.so|libssl3.so) echo nss ;;
    libnssutil3.so) echo nss-util ;;              libsoftokn3.so) echo nss-softokn ;;
    libfreebl3.so|libfreeblpriv3.so) echo nss-softokn-freebl ;;
    libX11.so.6|libX11-xcb.so.1) echo libX11 ;;   libXext.so.6) echo libXext ;;
    libXrender.so.1) echo libXrender ;;           libXau.so.6) echo libXau ;;
    libxcb*) echo libxcb ;;                       libpciaccess.so.0) echo libpciaccess ;;
    libexpat.so.1) echo expat ;;                  libdbus-1.so.3) echo dbus-libs ;;
    libfontconfig.so.1) echo fontconfig ;;        libfreetype.so.6) echo freetype ;;
    libpng16.so.16) echo libpng ;;                libsqlite3.so.0) echo sqlite-libs ;;
    libffi.so.6) echo libffi ;;                   libuuid.so.1) echo libuuid ;;
    libglib-2.0.so.0|libgobject-2.0.so.0|libgio-2.0.so.0|libgmodule-2.0.so.0) echo glib2 ;;
    libnspr4.so|libplc4.so|libplds4.so) echo nspr ;;                     *) echo "" ;;
  esac
}

mkdir -p "$LIBS"
missing() { LD_LIBRARY_PATH="$LIBS/usr/lib64" ldd "$CHROME" $(find "$LIBS/usr/lib64" -maxdepth 1 -name '*.so*' 2>/dev/null) 2>/dev/null | awk '/not found/{print $1}' | sort -u; }
for round in 1 2 3 4 5 6; do
  need=$(missing)
  [ -z "$need" ] && break
  added=0
  for lib in $need; do
    pkg=$(package_for "$lib")
    if [ -n "$pkg" ]; then fetch "$pkg" && added=1; fi
    # nss opens these by itself later, so ldd never names them.
    if [ "$pkg" = nss ]; then fetch nss-softokn && fetch nss-softokn-freebl; fi
  done
  [ "$added" = 1 ] || break
done
rm -f "$LIBS"/.list-*

printf '#!/bin/sh\nLD_LIBRARY_PATH="%s${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" exec "%s" "$@"\n' "$LIBS/usr/lib64" "$CHROME" > "$LAUNCH"
chmod 755 "$LAUNCH"

left=$(missing)
[ -n "$left" ] && { echo "Still missing:"; echo "$left"; }
if timeout 60 "$LAUNCH" --headless --no-sandbox --disable-gpu --dump-dom 'data:text/html,<p>ok</p>' 2>"$LIBS/last-error.log" | grep -q '<p>ok</p>'; then
  echo "OK  headless Chrome runs. Put this in .env:  CHROME_PATH=$LAUNCH"
else
  echo "FAILED  Chrome does not start. Last messages:"; tail -5 "$LIBS/last-error.log"; exit 1
fi
