#!/bin/bash
# Read-only check of a cPanel account for the SaaS backend and renderer. It changes nothing and sends nothing.
#   bash check-host.sh            (optionally: CHROME=/path/to/chrome-headless-shell bash check-host.sh)
ok()   { printf '  OK     %s\n' "$*"; }
bad()  { printf '  MISSING %s\n' "$*"; }
note() { printf '  note   %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

echo "System"
note "$(cat /etc/redhat-release 2>/dev/null || uname -sr)"
note "glibc: $(getconf GNU_LIBC_VERSION 2>/dev/null)   (Node 22 and Chrome need 2.28 or newer)"
note "CPU threads: $(nproc)"

echo "Limits for this account (these matter more than the machine's size)"
note "max processes: $(ulimit -u)   open files: $(ulimit -n)   virtual memory: $(ulimit -v)   CPU seconds: $(ulimit -t)"
for f in /sys/fs/cgroup/memory.max /sys/fs/cgroup/cpu.max; do [ -r "$f" ] && note "$f: $(cat "$f")"; done
have quota && { quota -s 2>/dev/null | sed 's/^/  note   /'; }
df -h "$HOME" | tail -1 | awk '{print "  note   disk: " $4 " free of " $2 " (" $5 " used)"}'
note "CloudLinux limits are in cPanel under 'Resource Usage': please note CPU, physical memory, entry processes and IO."

echo "PHP"
if have php; then
  v=$(php -r 'echo PHP_VERSION;'); php -r 'exit(PHP_VERSION_ID >= 80100 ? 0 : 1);' && ok "PHP $v" || bad "PHP 8.1+ (found $v; change it in cPanel > MultiPHP)"
  for e in pdo_mysql curl sodium mbstring openssl posix; do php -m | grep -qix "$e" && ok "extension $e" || bad "extension $e"; done
  d=$(php -r 'echo ini_get("disable_functions");'); case ",$d," in *proc_open*) bad "proc_open is disabled" ;; *) ok "proc_open (command line; the website's PHP may differ)" ;; esac
  php -r 'exit(defined("PASSWORD_ARGON2ID") ? 0 : 1);' && ok "Argon2id passwords" || note "no Argon2id; bcrypt will be used"
else bad "php"; fi
have composer && ok "composer" || note "composer not on PATH (you can upload the vendor folder instead)"
have mysql && ok "mysql client" || note "no mysql client (the database is still usable from PHP)"

echo "Renderer"
NODE=""
for n in "$(command -v node)" /opt/alt/alt-nodejs24/root/usr/bin/node /opt/alt/alt-nodejs22/root/usr/bin/node /opt/cpanel/ea-nodejs22/bin/node "$HOME"/node/bin/node; do
  [ -x "$n" ] && "$n" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)' 2>/dev/null && { NODE=$n; break; }
done
[ -n "$NODE" ] && ok "Node $("$NODE" -v) at $NODE" || bad "Node 22.19 or newer (cPanel > Setup Node.js App, or a tarball in ~/node)"
have ffmpeg && ok "ffmpeg $(ffmpeg -version | head -1 | awk '{print $3}')" || bad "ffmpeg (a static build in ~/bin works)"
have ffprobe && ok "ffprobe" || bad "ffprobe"
have python3 && note "python3 $(python3 -V 2>&1 | awk '{print $2}') (the free local voice needs 3.10 to 3.13)" || bad "python3 (needed for the local voice)"
[ -x /usr/bin/setsid ] && ok "setsid" || note "no setsid: cancelled jobs may leave helpers running briefly"
C=${CHROME:-$(command -v chromium-browser chromium google-chrome 2>/dev/null | head -1)}
if [ -n "$C" ] && [ -x "$C" ]; then
  miss=$(ldd "$C" 2>/dev/null | awk '/not found/{print $1}' | tr '\n' ' ')
  [ -n "$miss" ] && bad "Chrome libraries: $miss"
  if timeout 40 "$C" --headless --no-sandbox --disable-gpu --dump-dom 'data:text/html,<p>ok</p>' 2>/dev/null | grep -q '<p>ok</p>'; then ok "headless Chrome runs ($C)"; else bad "headless Chrome does not run ($C)"; fi
else
  bad "Chrome. Download 'chrome-headless-shell' (linux64) from https://googlechromelabs.github.io/chrome-for-testing/ into your home folder, then run: CHROME=~/chrome-headless-shell-linux64/chrome-headless-shell bash check-host.sh"
fi

echo "Scheduling"
have crontab && crontab -l >/dev/null 2>&1; [ $? -le 1 ] && have crontab && ok "crontab" || note "use cPanel > Cron Jobs"
echo
echo "Also ask your host: is video rendering (headless Chrome + ffmpeg, a few minutes of full CPU per video) allowed?"
