#!/bin/bash
# The local voice on CloudLinux / RHEL 8 without root: espeak-ng (pronunciation) from the official AlmaLinux 8
# repository, unpacked under the engine's data folder, then the usual voice install.
#   bash ~/shorts-studio/saas/setup-voice.sh
set -euo pipefail
SAAS="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$SAAS")"
DATA="$SAAS/storage/engine-data"
LIBS="$DATA/espeak"
for t in curl ldd python3; do command -v "$t" >/dev/null || { echo "Missing tool: $t"; exit 1; }; done
. "$SAAS/rpm-home.sh"

package_for() {
  case "$1" in
    libpcaudio.so.0) echo pcaudiolib ;;          libsonic.so.0) echo sonic ;;
    libpulse.so.0|libpulse-simple.so.0|libpulsecommon-*) echo pulseaudio-libs ;;
    libasound.so.2) echo alsa-lib ;;             libsndfile.so.1) echo libsndfile ;;
    libFLAC.so.8) echo flac-libs ;;              libogg.so.0) echo libogg ;;
    libvorbis.so.0|libvorbisenc.so.2) echo libvorbis ;;
    libgsm.so.1) echo gsm ;;                     libasyncns.so.0) echo libasyncns ;;
    libtdb.so.1) echo libtdb ;;                  libICE.so.6) echo libICE ;;
    libSM.so.6) echo libSM ;;                    libXtst.so.6) echo libXtst ;;
    libXi.so.6) echo libXi ;;                    libXext.so.6) echo libXext ;;
    libX11.so.6) echo libX11 ;;                libX11-xcb.so.1) echo libX11-xcb ;;
    libxcb.so.1) echo libxcb ;;
    libXau.so.6) echo libXau ;;                  *) echo "" ;;
  esac
}

mkdir -p "$LIBS"
[ -e "$LIBS/usr/lib64/libespeak-ng.so.1" ] || fetch espeak-ng
libfiles() { find "$LIBS/usr/lib64" -name '*.so*' 2>/dev/null; }
missing() { LD_LIBRARY_PATH="$LIBS/usr/lib64:$LIBS/usr/lib64/pulseaudio" ldd $(libfiles) 2>/dev/null | awk '/not found/{print $1}' | sort -u; }
for round in 1 2 3 4 5 6 7 8; do
  need=$(missing)
  [ -z "$need" ] && break
  added=0
  for lib in $need; do
    pkg=$(package_for "$lib")
    if [ -n "$pkg" ]; then fetch "$pkg" && added=1; fi
  done
  [ "$added" = 1 ] || break
done
rm -f "$LIBS"/.list-*
left=$(missing)
[ -n "$left" ] && { echo "Still missing:"; echo "$left"; }

for d in /opt/alt/alt-nodejs24/root/usr/bin /opt/alt/alt-nodejs22/root/usr/bin; do [ -x "$d/node" ] && { export PATH="$d:$PATH"; break; }; done
[ -d /opt/alt/python311/bin ] && export PATH="/opt/alt/python311/bin:$PATH"
cd "$ROOT" && SHARK_SHORTS_STUDIO_DATA="$DATA" EXPLAINER_ROOT="$DATA/explainer-video" node src/setup.ts --voice kokoro --app skip
