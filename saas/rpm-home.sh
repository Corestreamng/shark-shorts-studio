# Shared by setup-chrome.sh and setup-voice.sh: take packages from the official AlmaLinux 8 repository and
# unpack them inside the home folder, without root. Expects $LIBS to be set.
MIRROR="${MIRROR:-https://repo.almalinux.org/almalinux/8}"

# Unpack an .rpm into the current folder. Shared hosts often lack rpm2cpio and cpio, so this reads the
# package itself: an xz-compressed cpio archive follows the headers.
unrpm() {
  python3 - "$1" <<'PY'
import lzma, os, stat, sys

data = open(sys.argv[1], 'rb').read()
start = data.find(b'\xfd7zXZ\x00')
if start < 0:
    sys.exit('unsupported package compression')
a = lzma.LZMADecompressor().decompress(data[start:])
pos = 0
align = lambda n: (n + 3) & ~3
while a[pos:pos + 6] in (b'070701', b'070702'):
    f = [int(a[pos + 6 + i * 8:pos + 14 + i * 8], 16) for i in range(13)]
    mode, size, namesize = f[1], f[6], f[11]
    name = a[pos + 110:pos + 110 + namesize - 1].decode()
    body = align(pos + 110 + namesize)
    pos = align(body + size)
    if name == 'TRAILER!!!':
        break
    path = os.path.normpath(name.lstrip('./'))
    if path.startswith('..') or os.path.isabs(path):
        sys.exit('refusing path ' + name)
    if stat.S_ISDIR(mode):
        os.makedirs(path, exist_ok=True)
        continue
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    if os.path.lexists(path):
        os.remove(path)
    if stat.S_ISLNK(mode):
        os.symlink(a[body:body + size].decode(), path)
    elif stat.S_ISREG(mode):
        with open(path, 'wb') as out:
            out.write(a[body:body + size])
        os.chmod(path, mode & 0o755)
PY
}

listing() { # repository folder, first letter of the package
  [ -s "$LIBS/.list-$1-$2" ] || curl -fsS "$MIRROR/$1/x86_64/os/Packages/" | grep -o 'href="[^"]*\.x86_64\.rpm"' | cut -d'"' -f2 > "$LIBS/.list-$1-$2"
  cat "$LIBS/.list-$1-$2"
}

fetch() { # package name
  local repo file
  # Several missing files can come from one package: unpack it once per run.
  case " ${FETCHED:-} " in *" $1 "*) return 0 ;; esac
  FETCHED="${FETCHED:-} $1"
  for repo in AppStream BaseOS; do
    file=$(listing "$repo" all | grep -E "^$(printf '%s' "$1" | sed 's/[.+]/\\&/g')-[0-9]" | sort -V | tail -1 || true)
    [ -n "$file" ] || continue
    echo "  adding $file"
    curl -fsS -o "$LIBS/$file" "$MIRROR/$repo/x86_64/os/Packages/$file"
    (cd "$LIBS" && unrpm "$file" && rm "$file")
    return 0
  done
  echo "  could not find the package $1"; return 1
}

