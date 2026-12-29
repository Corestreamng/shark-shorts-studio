// Sample videos play only while they are on screen, and not at all for people who asked for less motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const seen = new IntersectionObserver(items => items.forEach(({ target, isIntersecting }) => {
  if (isIntersecting && !still.matches) target.play().catch(() => {}); else target.pause();
}), { threshold: 0.3 });
document.querySelectorAll('video[data-loop]').forEach(v => {
  seen.observe(v);
  v.addEventListener('click', () => (v.paused ? v.play() : v.pause()));
});

// Intuitive PWA install helper on /download (iPhone/iPad Safari, macOS Safari, Chromium).
const pwaBox = document.querySelector('[data-pwa]');
if (pwaBox) {
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMac = !isIos && /Macintosh|Mac OS X/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS/i.test(ua);
  const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const setPanel = name => pwaBox.querySelectorAll('[data-pwa-panel]').forEach(el => {
    el.hidden = el.getAttribute('data-pwa-panel') !== name;
  });
  const installBtn = pwaBox.querySelector('[data-pwa-install]');
  let deferred = null;

  if (isStandalone) {
    setPanel('installed');
  } else if (isIos) {
    setPanel('ios');
  } else if (isMac && isSafari) {
    setPanel('mac');
  } else {
    setPanel('generic');
  }

  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    if (!isStandalone) setPanel('prompt');
  });
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferred) return;
      deferred.prompt();
      try { await deferred.userChoice; } catch {}
      deferred = null;
      setPanel('installed');
    });
  }
  addEventListener('appinstalled', () => setPanel('installed'));
}

// Highlight the matching desktop download card on /download.
const desktopCards = document.querySelectorAll('[data-desktop]');
if (desktopCards.length) {
  const ua = navigator.userAgent || '';
  const match = /Win/i.test(ua)
    ? 'windows'
    : /Mac/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua)
      ? 'macos-arm64'
      : /Linux/i.test(ua) && !/Android/i.test(ua)
        ? (/aarch64|arm64/i.test(ua) ? 'linux-arm64' : 'linux-x64')
        : '';
  desktopCards.forEach(card => {
    if (card.getAttribute('data-desktop') === match) {
      card.classList.add('featured');
      const btn = card.querySelector('a.button');
      if (btn) btn.classList.remove('quiet');
    }
  });
}
