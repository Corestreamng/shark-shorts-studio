<?php
namespace App;

/** The public pages. Words follow docs/WORDING.md; tests/wording.php checks them. */
final class Site
{
    /** Clips made with the studio's own looks: file, name, what it suits. */
    public const CLIPS = [
        ['storybook-paper-cutout', 'Paper storybook', 'Gentle stories and early learning'],
        ['subsea-cable-exploded', 'Cutaway model', 'How something is built'],
        ['vivid-flat-infographic', 'Bold flat characters', 'Money, news and civics'],
        ['deep-cosmos-voyager', 'Deep space', 'Astronomy and big numbers'],
        ['lost-harbor-cartography', 'Old map', 'History and journeys'],
        ['compound-ledger-curve', 'Vault and ledger', 'Saving and interest'],
        ['islet-micro-anatomy', 'Anatomy model', 'Health and biology'],
        ['painted-fable-stage', 'Painted fable', 'Stories with a lesson'],
        ['colonnade-stone-walk', 'Ancient buildings', 'Places and architecture'],
        ['bioluminescent-atp-cell', 'Inside a cell', 'Science close up'],
        ['retaining-wall-moments', 'Engineering board', 'Forces and formulas'],
        ['wave-search-visualizer', 'Living network', 'Computing and maths'],
    ];

    private const PAGES = [
        '/' => 'home', '/pricing' => 'pricing', '/examples' => 'examples', '/download' => 'download', '/help' => 'help', '/contact' => 'contact', '/status' => 'status',
        '/terms' => 'legal', '/privacy' => 'legal', '/refunds' => 'legal',
    ];

    public static function handle(string $method, string $path): bool
    {
        if ($path === '/robots.txt') {
            header('Content-Type: text/plain');
            echo "User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /receipt/\nSitemap: " . self::url('/sitemap.xml') . "\n";
            return true;
        }
        if ($path === '/sitemap.xml') {
            header('Content-Type: application/xml');
            echo '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . implode('', array_map(fn ($p) => '<url><loc>' . Http::e(self::url($p)) . '</loc></url>', array_keys(self::PAGES))) . '</urlset>';
            return true;
        }
        if ($path === '/contact' && $method === 'POST') {
            self::contact($_POST);
            return true;
        }
        $path = $path === '/' ? '/' : rtrim($path, '/');
        $page = self::PAGES[$path] ?? null;
        if (!$page || ($method !== 'GET' && $method !== 'HEAD')) {
            return false;
        }
        self::$page($path);
        return true;
    }

    public static function url(string $p = '/'): string
    {
        return rtrim(Env::get('APP_URL'), '/') . $p;
    }

    /** Same page, for links and files: works in a subfolder too. */
    private static function to(string $p): string
    {
        return Http::e(rtrim((string) parse_url(Env::get('APP_URL'), PHP_URL_PATH), '/') . $p);
    }

    private static function file(string $f): string
    {
        return self::to("/site/$f") . '?v=' . (@filemtime(dirname(__DIR__) . "/public/site/$f") ?: 0);
    }

    /** Every page a visitor sees, including sign-in and receipt pages, is this shell. */
    public static function shell(string $title, string $body, string $about = '', int $status = 200, string $path = '', bool $index = true): void
    {
        http_response_code($status);
        header('Content-Type: text/html; charset=utf-8');
        header("Content-Security-Policy: default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data:; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
        $e = Http::e(...);
        $news = Settings::get('announcement');
        $nav = '';
        foreach (['/examples' => 'Examples', '/pricing' => 'Pricing', '/download' => 'App', '/help' => 'Help'] as $p => $l) {
            $nav .= '<a href="' . self::to($p) . '">' . $l . '</a>';
        }
        $foot = '';
        foreach (['/pricing' => 'Pricing', '/download' => 'Download app', '/help' => 'Help', '/contact' => 'Contact', '/status' => 'Service status', '/terms' => 'Terms', '/privacy' => 'Privacy', '/refunds' => 'Refunds'] as $p => $l) {
            $foot .= '<a href="' . self::to($p) . '">' . $l . '</a>';
        }
        $name = 'Shark Shorts Studio';
        echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . $e($path === '/' ? $title : "$title | $name") . '</title>'
            . ($about !== '' ? '<meta name="description" content="' . $e($about) . '"><meta property="og:description" content="' . $e($about) . '">' : '')
            . ($index && $status === 200 && $path !== '' ? '<link rel="canonical" href="' . $e(self::url($path)) . '">' : '<meta name="robots" content="noindex">')
            . '<meta property="og:title" content="' . $e($title) . '"><meta property="og:type" content="website"><meta property="og:image" content="' . $e(self::url('/site/og-image.jpg')) . '"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' . $e($title) . '">' . ($about !== '' ? '<meta name="twitter:description" content="' . $e($about) . '">' : '') . '<meta name="twitter:image" content="' . $e(self::url('/site/og-image.jpg')) . '"><meta name="theme-color" content="#0a1626">'
            . '<link rel="icon" href="' . self::file('favicon.png') . '">'
            . ($path === '/download' ? '<link rel="manifest" href="' . self::to('/app/manifest.json') . '">' : '')
            . '<link rel="stylesheet" href="' . self::file('site.css') . '"><script src="' . self::file('site.js') . '" defer></script></head><body>'
            . '<a class="skip" href="#main">Skip to the page</a>' . ($news !== '' ? '<div class="news">' . $e($news) . '</div>' : '')
            . '<header class="in top"><a class="home" href="' . self::to('/') . '"><img src="' . self::file('logo.svg') . '" alt="" width="34" height="34">' . $name . '</a><nav>' . $nav . '</nav><a class="button small quiet signin" href="' . self::to('/app/') . '">Sign in</a></header>'
            . '<main id="main">' . $body . '</main>'
            . '<footer><div class="in"><span class="name">' . $name . '</span>' . $foot . '</div></footer></body></html>';
    }

    /** Short pages: confirm an email, choose a password, an error. */
    public static function simple(string $title, string $body, int $status = 200): void
    {
        self::shell($title, '<div class="text"><div class="in"><h1>' . Http::e($title) . '</h1>' . $body . '</div></div>', '', $status, index: false);
    }

    private static function start(string $label = 'Make your first video free'): string
    {
        return '<a class="button" href="' . self::to('/app/') . '">' . $label . '</a>';
    }

    /** Clips shown on the home page and /examples: admin selection when saved, otherwise the 12 built-in samples. */
    public static function homeClips(): array
    {
        $ids = Styles::homeIds();
        if (!$ids) {
            return self::CLIPS;
        }
        $builtin = [];
        foreach (self::CLIPS as $c) {
            $builtin[$c[0]] = $c;
        }
        $meta = Styles::homeMeta();
        $out = [];
        foreach ($ids as $id) {
            if (isset($meta[$id])) {
                $out[] = [$id, $meta[$id][0], $meta[$id][1]];
            } elseif (isset($builtin[$id])) {
                $out[] = $builtin[$id];
            } else {
                $out[] = [$id, ucwords(str_replace('-', ' ', $id)), ''];
            }
        }
        return $out ?: self::CLIPS;
    }

    /** @return string[] style ids currently shown on the home page and /examples */
    public static function homeStyleIds(): array
    {
        return array_column(self::homeClips(), 0);
    }

    private static function clipUrl(string $id, string $kind): string
    {
        $static = Styles::staticClipPath($id, $kind);
        if ($static !== null) {
            $ext = $kind === 'poster' ? 'webp' : 'mp4';
            return self::file("clips/$id.$ext");
        }
        return self::to("/site/style/$id/$kind");
    }

    private static function clip(array $c): string
    {
        return '<video data-loop muted loop playsinline preload="none" poster="' . self::clipUrl($c[0], 'poster') . '" src="' . self::clipUrl($c[0], 'preview') . '" aria-label="Sample clip: ' . Http::e($c[1]) . '"></video>';
    }

    private static function looks(array $clips): string
    {
        return '<div class="looks">' . implode('', array_map(fn ($c) => '<figure>' . self::clip($c) . '<figcaption><b>' . Http::e($c[1]) . '</b>' . Http::e($c[2]) . '<a class="use-look" href="' . self::to('/app/?style=' . rawurlencode($c[0])) . '">Use this look</a></figcaption></figure>', $clips)) . '</div>';
    }

    private static function free(): array
    {
        return Db::row("SELECT * FROM plans WHERE code = 'ours-free'") ?? Db::row('SELECT * FROM plans WHERE is_free = 1 ORDER BY id LIMIT 1');
    }

    private static function plural(int $n, string $one): string
    {
        return number_format($n) . " $one" . ($n === 1 ? '' : 's');
    }

    private static function length(int $s): string
    {
        return $s % 60 ? self::plural($s, 'second') : self::plural(intdiv($s, 60), 'minute');
    }

    private static function wait(): string
    {
        return Settings::get('approval_needed') === '1' ? ' We open new accounts by hand, usually within one working day.' : '';
    }

    private static function home(): void
    {
        $f = self::free();
        $all = self::homeClips();
        $n = count($all);
        $heroIdx = $n >= 5 ? [4, 2, 1, 0, 3] : array_map(fn ($k) => $k % $n, range(0, min(4, $n - 1)));
        $hero = array_map(fn ($i) => self::clip($all[$i]), $heroIdx);
        $showcase = $n > 5 ? array_slice($all, 5, 6) : array_slice($all, 0, 6);
        $lookCount = $n === 1 ? '1 sample look' : "$n sample looks";
        $sample = trim(Settings::get('sample_video_url'));
        $sampleOk = $sample !== '' && (str_starts_with($sample, '/') || (str_starts_with($sample, 'https://') && str_starts_with($sample, rtrim(Env::get('APP_URL'), '/') . '/')));
        $sampleBlock = $sampleOk
            ? '<section class="white"><div class="in sample-film"><h2>Watch one finished sample clip</h2><p>Narrated voice, animated scenes and captions, made from one topic line.</p><video controls playsinline preload="metadata" poster="' . self::file('clips/subsea-cable-exploded.webp') . '" src="' . Http::e($sample) . '"></video></div></section>'
            : '';
        $wave = fn (string $c, int $y, string $o) => "<path d=\"M0 $y Q60 " . ($y - 22) . " 120 $y T240 $y T360 $y T480 $y T600 $y T720 $y T840 $y T960 $y T1080 $y T1200 $y V80 H0 Z\" fill=\"$c\" fill-opacity=\"$o\"/>";
        self::shell('Explainer videos from one line of text',
            '<div class="hero"><div class="in"><h1>Explainer videos from one line of text</h1><p>Type a topic. The studio writes the script, checks its claims, records the voice and draws every scene. You get a finished vertical video, ready to post.</p>'
            . '<form class="idea" method="get" action="' . self::to('/app/') . '"><input name="topic" maxlength="200" placeholder="Try: Why do cats always land on their feet?" aria-label="Your video topic"><button type="submit">Make your first video free</button></form>'
            . '<div class="do"><a class="button quiet" href="' . self::to('/pricing') . '">See plans</a><a class="button quiet" href="' . self::to('/download') . '">Get the Android app</a></div>'
            . '<p class="note">No card needed.' . self::wait() . '</p>'
            . '<ul class="facts" aria-label="What is included"><li>' . $lookCount . '</li><li>Natural voices included</li><li>Claims checked with sources</li><li>MP4, audio and captions</li></ul></div>'
            . '<div class="shore"><div class="fins">' . implode('', $hero) . '</div><svg viewBox="0 0 1200 80" preserveAspectRatio="none" aria-hidden="true">' . $wave('#0e5b66', 24, '.55') . $wave('#0a3a45', 48, '1') . '</svg></div></div>'
            . $sampleBlock
            . '<section class="sea"><div class="in"><h2>From idea to video in four steps</h2><ol class="steps">'
            . '<li><h3>Type your topic</h3><p>One sentence is enough: "Why do cats always land on their feet?" Pick a look and a length.</p></li>'
            . '<li><h3>Read the script</h3><p>Change any line, or ask for a change in plain words. Claims we could not confirm are marked for you.</p></li>'
            . '<li><h3>Choose the voice and pictures</h3><p>Hear it before you decide. Redraw one scene without touching the rest.</p></li>'
            . '<li><h3>Download and post</h3><p>A vertical video with captions, plus a title, a description and tags to paste.</p></li></ol></div></section>'
            . '<section class="plain"><div class="in"><h2>Pick a look that fits the subject</h2><p>Every look is drawn and animated for your script. These are sample clips; your video uses your own words and scenes.</p>' . self::looks($showcase) . '<p><br><a href="' . self::to('/examples') . '">See more examples</a></p></div></section>'
            . '<section class="white"><div class="in split"><div><h2>Start quickly, take control when you want it</h2><p>Simple view takes you from idea to video in one path. Pro view opens every setting on the same video. Switch at any time and keep your work.</p>' . self::start('Start free') . '</div><ul class="can">'
            . '<li><b>Your script, line by line</b>Edit the words, and only the changed parts are made again.</li><li><b>A voice at no extra cost</b>Natural voices are included in every plan.</li><li><b>Our AI or yours</b>Use the AI we provide, or connect your own account and pay less here.</li><li><b>Your files</b>Download the video, a version without sound, the voice and the captions.</li></ul></div></section>'
            . '<section class="plain"><div class="in split"><div><h2>What free includes</h2><p>' . self::plural((int) $f['videos'], 'finished video') . ' a month, each up to ' . self::length((int) $f['max_seconds']) . ($f['watermark'] ? ', with a small credit line' : '') . '. It stays free. It never turns into a paid plan by itself.</p><a class="button quiet" href="' . self::to('/pricing') . '">Compare plans</a></div><div>' . self::faq(4) . '<p><br><a href="' . self::to('/help') . '">More answers</a></p></div></div></section>',
            'Type a topic and get a finished vertical explainer video: script, fact check, voice, animated scenes and captions. Free to start, no card needed.', path: '/');
    }

    private static function examples(): void
    {
        self::shell('Example looks', '<section class="plain"><div class="in"><h1>Example looks</h1><p>Sample clips made with looks you can choose in the studio. Your video uses your own topic, script and scenes.</p>' . self::looks(self::homeClips()) . '<p><br>' . self::start() . '</p></div></section>', 'Sample clips of the looks you can choose for your explainer videos.', path: '/examples');
    }

    private static function safeHttps(string $url): string
    {
        $u = trim($url);
        return preg_match('#^https://[^\s<>"\']+$#i', $u) ? $u : '';
    }

    private static function bundledApk(): ?array
    {
        $apk = dirname(__DIR__) . '/public/apk/shark-shorts.apk';
        if (!is_file($apk)) {
            return null;
        }
        $meta = json_decode((string) @file_get_contents(dirname(__DIR__) . '/public/apk/version.json'), true);
        $bytes = is_array($meta) && !empty($meta['sizeBytes']) ? (int) $meta['sizeBytes'] : (int) filesize($apk);
        return [
            'url' => self::to('/apk/shark-shorts.apk'),
            'version' => is_array($meta) && !empty($meta['version']) ? (string) $meta['version'] : '',
            'mb' => $bytes > 0 ? round($bytes / 1048576, 1) . ' MB' : '',
        ];
    }

    private static function desktopLink(string $base, string $file): string
    {
        if (is_file(dirname(__DIR__) . "/public/desktop/$file")) {
            return self::to("/desktop/$file");
        }
        if ($base === '') {
            return '';
        }
        $clean = rtrim($base, '/');
        return Http::e(str_contains($clean, '/releases/') ? "$clean/download/$file" : "$clean/$file");
    }

    private static function download(): void
    {
        $local = self::bundledApk();
        $mirror = self::safeHttps(Settings::get('android_apk_url'));
        $desktopBase = self::safeHttps(Settings::get('desktop_downloads_url'));
        $apkUrl = $local ? $local['url'] : $mirror;
        $apkNote = $local
            ? 'Direct download from this server' . ($local['version'] !== '' ? ' · version ' . $local['version'] : '') . ($local['mb'] !== '' ? ' · ' . $local['mb'] : '') . '.'
            : 'Opens our GitHub Releases page. Pick the file named shark-shorts-*.apk.';
        $ios = self::safeHttps(Settings::get('ios_app_url'));
        $androidCard = '<div class="plan featured"><span class="badge-top">Available now</span><h2>Android app</h2><span class="note">Use your account on your phone to write scripts, check voices and download finished videos.</span>'
            . '<ul><li>Same account and videos as the website</li><li>No prices or payment links inside the phone app</li><li>Works after server upgrades on the same address</li></ul>'
            . ($apkUrl !== ''
                ? '<a class="button" href="' . ($local ? $apkUrl : Http::e($apkUrl)) . '"' . ($local ? ' download' : ' rel="noopener"') . '>Download Android APK</a>'
                    . '<p class="note"><br>' . Http::e($apkNote) . ($local && $mirror !== '' ? ' <a href="' . Http::e($mirror) . '" rel="noopener">All releases on GitHub</a>.' : '') . '</p>'
                : '<p class="note">The Android download link is not set yet. Use the web app below today.</p>')
            . '</div>';
        $pwaCard = '<div class="plan" data-pwa><h2>iPhone, iPad and Mac</h2><span class="note">Install the studio app straight from your browser, with no app store wait.</span>'
            . '<div data-pwa-panel="ios" hidden><ol class="pwa-steps"><li>Open this studio in Safari.</li><li>Tap the <b>Share</b> button in Safari.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol><a class="button" href="' . self::to('/app/') . '">Open app in Safari</a></div>'
            . '<div data-pwa-panel="mac" hidden><ol class="pwa-steps"><li>Open the studio in Safari.</li><li>In the top menu bar, click <b>File</b>, then <b>Add to Dock</b>.</li><li>Click <b>Add</b> to keep it in your Dock like a Mac app.</li></ol><a class="button" href="' . self::to('/app/') . '">Open app to add to Dock</a></div>'
            . '<div data-pwa-panel="prompt" hidden><p class="note">Your browser can install this app in one click.</p><button type="button" class="button" data-pwa-install>Install app</button></div>'
            . '<div data-pwa-panel="installed" hidden><p class="good">Already installed on this device.</p><a class="button quiet" href="' . self::to('/app/') . '">Open app</a></div>'
            . '<div data-pwa-panel="generic"><ul><li><b>iPhone and iPad:</b> open in Safari, tap Share, then Add to Home Screen</li><li><b>Mac:</b> open in Safari, click File, then Add to Dock</li><li><b>Chrome or Edge:</b> click the install icon in the address bar</li></ul><a class="button quiet" href="' . self::to('/app/') . '">Open app to install</a></div>'
            . '</div>';
        $webCard = '<div class="plan"><h2>Use in any browser</h2><span class="note">Nothing to download on Windows, Linux, Mac or mobile.</span>'
            . '<ul><li>Nothing to install or update</li><li>Full settings, plans and payment options</li><li>Your videos stay synced with the Android and installed apps</li></ul>'
            . '<a class="button quiet" href="' . self::to('/app/') . '">Open web app</a></div>';
        $desktopItems = [
            ['windows', 'Windows', '64-bit desktop app (.zip)', 'shark-shorts-cloud-windows-x64.zip', 'Download for Windows'],
            ['macos-arm64', 'macOS (Apple silicon)', 'M1, M2, M3 and M4 Macs (.dmg)', 'shark-shorts-cloud-macos-arm64.dmg', 'Download for Mac'],
            ['macos-x64', 'macOS (Intel)', 'Older Intel Macs (.dmg)', 'shark-shorts-cloud-macos-x64.dmg', 'Download Intel Mac'],
            ['linux-x64', 'Linux (x64)', '64-bit Linux desktops (.tar.gz)', 'shark-shorts-cloud-linux-x64.tar.gz', 'Download for Linux'],
            ['linux-arm64', 'Linux (ARM64)', 'ARM Linux desktops (.tar.gz)', 'shark-shorts-cloud-linux-arm64.tar.gz', 'Download Linux ARM64'],
        ];
        $desktopCards = '';
        foreach ($desktopItems as [$key, $label, $sub, $file, $btn]) {
            $url = self::desktopLink($desktopBase, $file);
            if ($url === '') {
                continue;
            }
            $desktopCards .= '<div class="plan desktop-card" data-desktop="' . $key . '"><h3>' . $label . '</h3><span class="note">' . $sub . '</span><a class="button quiet" href="' . $url . '" rel="noopener">' . $btn . '</a></div>';
        }
        $desktopSection = $desktopCards !== ''
            ? '<section class="desktop-dl"><h2>Desktop apps</h2><p>Small apps that connect to this service. No video tools to install on your computer. Sign in with your email and password.</p><div class="desktop-grid">' . $desktopCards . '</div><p class="note">On first launch, macOS and Windows may ask before opening an unsigned app. On Mac you can also use Safari, click File, then Add to Dock.</p></section>'
            : '';
        $iosStore = $ios !== ''
            ? '<div class="packs"><h2>App Store</h2><p>Prefer the App Store on iPhone or iPad? <a href="' . Http::e($ios) . '" rel="noopener">Get Shark Shorts Studio on the App Store</a>.</p></div>'
            : '';
        $how = '<div class="split"><div><h2>How to install the Android APK</h2><ol>'
            . '<li>Tap Download Android APK above to save the file to your phone.</li>'
            . '<li>Open the downloaded file. If Android asks, allow your browser to install apps.</li>'
            . '<li>Open Shark Shorts Studio and sign in with your email or Google account.</li></ol></div>'
            . '<div><h2>Good to know</h2><p>The apps connect to this service over HTTPS. Plans and upgrades stay on the website, and your finished videos stay synced across every device.</p>'
            . '<p>If we move the service to a bigger server on the same web address, every installed app keeps working with no change.</p></div></div>';
        self::shell('Download the app', '<section class="plain"><div class="in"><h1>Get Shark Shorts Studio</h1><p>Install it on Android, iPhone, iPad, Mac, Windows, Linux or any browser. Your account and videos stay together everywhere.</p>'
            . '<div class="plans">' . $androidCard . $pwaCard . $webCard . '</div>' . $desktopSection . $iosStore . '<br><br>' . $how . '</div></section>',
            'Download the Shark Shorts Studio app for Android, Windows, macOS, Linux, iPhone and iPad, or open the web app.', path: '/download');
    }

    private static function pricing(): void
    {
        $c = Billing::catalog();
        $own = ($_GET['ai'] ?? '') === 'own';
        $year = ($_GET['per'] ?? '') === 'year';
        $cur = in_array($_GET['in'] ?? '', $c['currencies'], true) ? $_GET['in'] : Billing::defaultCurrency();
        $link = fn (array $change) => self::to('/pricing') . '?' . Http::e(http_build_query(array_merge(['ai' => $own ? 'own' : 'ours', 'per' => $year ? 'year' : 'month', 'in' => $cur], $change)));
        $tab = fn (string $label, bool $on, array $change) => '<a href="' . $link($change) . '"' . ($on ? ' aria-current="true"' : '') . " rel=\"nofollow\">$label</a>";
        $paid = array_filter($c['plans'], fn ($p) => !$p['free']);
        $bestSave = 0;
        foreach ($c['plans'] as $p) {
            if ($p['family'] !== ($own ? 'own' : 'ours') || $p['free']) {
                continue;
            }
            $mo = $p['prices']['month'][$cur]['amount'] ?? 0;
            $yr = $p['prices']['year'][$cur]['amount'] ?? 0;
            if ($mo > 0 && $yr > 0 && $yr < $mo * 12) {
                $bestSave = max($bestSave, (int) round((1 - ($yr / ($mo * 12))) * 100));
            }
        }
        $yearLabel = $bestSave >= 5 ? "Yearly (save $bestSave%)" : 'Yearly';
        $pick = '<div class="pick"><div>' . $tab('With our AI', !$own, ['ai' => 'ours']) . $tab('Bring your own AI', $own, ['ai' => 'own']) . '</div>'
            . ($paid ? '<div>' . $tab('Monthly', !$year, ['per' => 'month']) . $tab($yearLabel, $year, ['per' => 'year']) . '</div>' : '')
            . (count($c['currencies']) > 1 ? '<div>' . implode('', array_map(fn ($x) => $tab(Money::CURRENCIES[$x][0] . " $x", $x === $cur, ['in' => $x]), $c['currencies'])) . '</div>' : '') . '</div>';
        $cards = '';
        foreach ($c['plans'] as $p) {
            if ($p['family'] !== ($own ? 'own' : 'ours')) {
                continue;
            }
            $price = $p['prices'][$year ? 'year' : 'month'][$cur] ?? null;
            if (!$p['free'] && !$price) {
                continue;
            }
            $mo = $p['prices']['month'][$cur]['amount'] ?? 0;
            $yr = $p['prices']['year'][$cur]['amount'] ?? 0;
            $savePct = ($year && $mo > 0 && $yr > 0 && $yr < $mo * 12) ? (int) round((1 - ($yr / ($mo * 12))) * 100) : 0;
            $featured = !$p['free'] && str_ends_with($p['code'], '-creator');
            $tokens = $p['tokens'] === null ? ($own ? 'AI writing on your own account, no limit from us' : 'AI writing without a monthly limit') : 'AI writing: ' . number_format($p['tokens']) . ' tokens a month';
            $lines = [
                $p['videos'] === null ? 'Videos without a monthly limit' : self::plural($p['videos'], 'video') . ' a month', 'Up to ' . self::length($p['maxSeconds']) . ' each', $tokens,
                'Finished videos kept for ' . $p['videoDays'] . ' days', 'Keep up to ' . self::plural($p['projects'], 'video') . ' in ' . ($p['storageMb'] >= 1000 ? round($p['storageMb'] / 1000, 1) . ' GB' : $p['storageMb'] . ' MB') . ' of space',
            ];
            $li = implode('', array_map(fn ($x) => '<li>' . Http::e($x) . '</li>', $lines))
                . ($p['priority'] ? '<li>Ahead of free videos in the queue</li>' : '') . ($p['watermark'] ? '<li class="less">Small "Made with Shark Shorts Studio" line on videos</li>' : '<li>No credit line on videos</li>');
            $costNote = $p['free'] ? 'No card needed. Stays free.' : ($year ? 'a year. Cancel any time.' . ($savePct >= 5 ? " Save $savePct% compared to monthly." : '') : 'a month. Cancel any time.');
            $cards .= '<div class="plan' . ($featured ? ' featured' : '') . '">' . ($featured ? '<span class="badge-top">Popular choice</span>' : '') . '<h2>' . Http::e($p['name']) . '</h2><span class="note">' . Http::e($p['blurb']) . '</span><div class="cost">' . ($p['free'] ? 'Free' : Http::e($price['text'])) . '</div><span class="note">' . Http::e($costNote) . '</span><ul>' . $li . '</ul>'
                . '<a class="button' . ($p['free'] ? ' quiet' : '') . '" href="' . self::to('/app/') . ($p['free'] ? ($own ? '?ai=own' : '') : '?' . Http::e(http_build_query(['plan' => $p['code'], 'per' => $year ? 'year' : 'month', 'in' => $cur]))) . '">' . ($p['free'] ? 'Start free' : 'Choose ' . Http::e($p['name'])) . '</a></div>';
        }
        $packs = '';
        $shownPacks = array_values(array_filter($c['packs'], fn ($p) => isset($p['prices'][$cur]) && (!$own || $p['videos'] > 0)));
        if ($shownPacks) {
            $packs = '<div class="packs"><h2>Need a few more?</h2><p>Add a pack to any plan. Packs are used after your monthly amount and do not run out at the end of the month.</p><ul>' . implode('', array_map(fn ($p) => '<li><b>' . Http::e($p['name']) . '</b>, ' . Http::e($p['prices'][$cur]['text']) . ' once</li>', $shownPacks)) . '</ul></div>';
        }
        $payNote = $paid ? '<p class="note pay-note">Pay by card or bank transfer through Paystack. Have a discount code? Enter it when you choose a plan inside the studio.</p>' : '';
        self::shell('Pricing', '<section class="plain"><div class="in"><h1>Pay for the videos you make</h1><p>' . ($own ? 'Connect your own Claude, ChatGPT or Gemini account. You pay that company for the writing and pay us less.' : 'The AI is included, so there is nothing to set up.') . '</p>' . $pick . '<div class="plans">' . $cards . '</div>'
            . $payNote
            . (!$paid ? '<p class="note"><br>Paid plans are coming soon. Everything on this page is free to use today.</p>' : '') . $packs
            . '<div class="split"><div><br><br><h2>What counts as a video</h2><p>A video counts when it is finished. Making the same video again after a change is free five times. If something fails on our side, it does not count.</p></div><div><br><br><h2>What tokens are</h2><p>AI companies measure writing in tokens, which are small pieces of words. A short script with its checks and drawings uses some tens of thousands. In the app you simply see how much of the month is left.</p></div></div></div></section>',
            'Plans for Shark Shorts Studio. Start free with no card, use our AI or bring your own.', path: '/pricing');
    }

    public const FAQ = "Do I need to know video editing?\nNo. You type a topic and approve the script. The studio does the voice, the pictures and the timing.\n\n"
        . "Is the free plan really free?\nYes. It needs no card and it never turns into a paid plan by itself. The limits are on the pricing page.\n\n"
        . "Can I use the videos on YouTube, TikTok and Instagram?\nYes, also on channels that earn money. You are responsible for what your videos say, so read the script before you post.\n\n"
        . "How long does a video take?\nWriting takes a minute or two. Making the video takes longer, and depends on its length and on how many people are ahead of you. You can close the page and come back.\n\n"
        . "Are the facts correct?\nThe studio looks for sources and marks claims it could not confirm. It can still be wrong. Check anything important yourself.\n\n"
        . "What does \"bring your own AI\" mean?\nIf you already pay for a developer account with Claude, ChatGPT or Gemini, you can connect it with a key. That company bills you for the writing and you pay us less.\n\n"
        . "What happens when I reach a limit?\nNew work of that kind waits until your month starts again, or until you upgrade or add a pack. Work that has started is allowed to finish. Your videos stay.\n\n"
        . "Can I change from your AI to mine, or back?\nYes. In the app, open Settings, then AI and plan, then Change. The AI and the plan change together, and the screen says what ends, what you pay and when before anything happens.\n\n"
        . "How do I get help?\nIn the app, open Settings, then Help and messages. We answer there and by email.\n\n"
        . "How do I cancel?\nIn the app, open Settings, then AI and plan, then Cancel plan. You keep the plan until the end of the time you paid for.\n\n"
        . "Can I delete my account?\nYes. In the app, open Settings, then Account, or use the delete page. Your videos and any saved key are removed.";

    private static function faq(int $max = 99): string
    {
        $out = '';
        foreach (array_slice(preg_split('/\R{2,}/', trim(Settings::get('faq') ?: self::FAQ)), 0, $max) as $item) {
            [$q, $a] = array_pad(preg_split('/\R/', $item, 2), 2, '');
            $out .= '<details><summary>' . Http::e($q) . '</summary><p>' . nl2br(Http::e($a)) . '</p></details>';
        }
        return $out;
    }

    private static function help(): void
    {
        self::shell('Help', '<div class="text"><div class="in"><h1>Help</h1>' . self::faq() . '<h2>Still stuck?</h2><p>In the app, open Help and choose Contact support. Your video goes along with the message, so you do not have to explain what happened. You can also <a href="' . self::to('/contact') . '">write to us here</a>.</p></div></div>', 'Answers about making videos, plans, limits and cancelling.', path: '/help');
    }

    private static function contact(string|array $in = ''): void
    {
        if (is_array($in)) {
            Http::rateLimit('contact:' . Http::ip(), 5, 3600);
            $email = strtolower(Http::str($in, 'email'));
            $text = Http::str($in, 'text', 4000);
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $text === '') {
                throw new HttpError(422, 'Fill in your email and your message, then send it again.');
            }
            if (Http::str($in, 'website') === '') { // people never see this field; robots fill it in
                Db::run("INSERT INTO reports (kind, email, slug, body) VALUES ('support', ?, '', ?)", [$email, $text]);
                Mailer::alert('New message from the website', "$email:\n\n$text");
            }
            self::simple('Message sent', '<p>Thank you. We answer by email, usually within one working day.</p>');
            return;
        }
        $mail = Settings::get('support_email');
        self::shell('Contact', '<div class="text"><div class="in"><h1>Contact us</h1><p>We answer by email, usually within one working day.' . ($mail ? ' You can also write to <a href="mailto:' . Http::e($mail) . '">' . Http::e($mail) . '</a>.' : '') . '</p><form method="post"><label for="email">Your email</label><input id="email" name="email" type="email" required autocomplete="email"><label for="text">Your message</label><textarea id="text" name="text" required maxlength="4000"></textarea><div class="trap" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div><button>Send message</button></form></div></div>', 'Write to the people behind Shark Shorts Studio.', path: '/contact');
    }

    private static function status(): void
    {
        $h = Watch::health();
        $line = fn (string $what, bool $ok, string $good, string $bad) => '<div class="state"><span>' . $what . '</span><span class="' . ($ok ? 'good' : 'bad') . '">' . ($ok ? $good : $bad) . '</span></div>';
        $wait = $h['waitMinutes'];
        self::shell('Service status', '<div class="text"><div class="in"><h1>' . ($h['worker'] && !$h['maintenance'] ? 'Everything is working' : 'Some things are slower than usual') . '</h1>'
            . $line('Website and app', !$h['maintenance'], 'Working', 'Being updated') . $line('Making videos', $h['worker'], 'Working', 'Paused, we are on it') . $line('Queue', $wait < 30, $wait < 2 ? 'No wait' : "About $wait minutes", "Long, about $wait minutes")
            . '<p class="note"><br>Checked just now. Something wrong that is not shown here? <a href="' . self::to('/contact') . '">Tell us</a>.</p></div></div>', 'Is Shark Shorts Studio working right now?', path: '/status');
    }

    private static function legal(string $path): void
    {
        $id = substr($path, 1);
        $title = ['terms' => 'Terms of use', 'privacy' => 'Privacy policy', 'refunds' => 'Refunds'][$id];
        $text = Settings::get($id) ?: (string) file_get_contents(dirname(__DIR__) . "/views/$id.txt");
        $text = strtr($text, ['{support}' => Settings::get('support_email') ?: 'the contact page', '{url}' => self::url('')]);
        $html = '';
        foreach (preg_split('/\R{2,}/', trim($text)) as $b) {
            $b = Http::e(trim($b));
            $html .= match (true) {
                str_starts_with($b, '# ') => '<h2>' . substr($b, 2) . '</h2>',
                str_starts_with($b, '- ') => '<ul>' . implode('', array_map(fn ($l) => '<li>' . preg_replace('/^- /', '', $l) . '</li>', preg_split('/\R/', $b))) . '</ul>',
                default => '<p>' . nl2br($b) . '</p>',
            };
        }
        self::shell($title, '<div class="text"><div class="in"><h1>' . $title . '</h1>' . $html . '</div></div>', path: $path);
    }

    // ---------- after paying

    public static function paid(string $reference): void
    {
        $p = preg_match('/^ss-[a-f0-9]{20}$/', $reference) ? Billing::settle($reference) : null;
        $back = '<p><a class="button" href="' . self::to('/app/') . '">Back to the studio</a></p>';
        match ($p['status'] ?? '') {
            'paid' => self::simple('Thank you, payment received', '<p>' . Http::e($p['description']) . ' is active now. We emailed your receipt.</p>' . $back),
            'pending' => self::simple('We have not received the payment yet', '<p>A bank transfer can take a few minutes. When it arrives we switch everything on and email you.</p><p>If you did not pay, you were not charged, and you can start again from the studio.</p>' . $back),
            default => self::simple('The payment did not go through', '<p>You were not charged, or your bank is sending the money back. Try again, or use another card.</p>' . $back, 402),
        };
    }

    public static function receipt(string $reference, string $key): void
    {
        $p = hash_equals(Billing::receiptKey($reference), $key) ? Db::row("SELECT * FROM payments WHERE reference = ? AND paid_at IS NOT NULL", [$reference]) : null;
        if (!$p) {
            throw new HttpError(404, 'Not found');
        }
        $rows = ['Paid to' => 'Shark Shorts Studio', 'Paid by' => $p['email'], 'For' => $p['description'], 'Amount' => Money::show((int) $p['amount'], $p['currency']) . ' ' . $p['currency'], 'Date' => gmdate('j F Y', strtotime($p['paid_at'] . ' UTC')), 'Receipt number' => $p['reference'], 'Status' => ($p['status'] === 'paid' ? 'Paid' : 'Refunded') . ($p['live'] ? '' : ' (test payment, no money moved)')];
        self::simple('Receipt', '<div class="paper"><table>' . implode('', array_map(fn ($k, $v) => "<tr><th>$k</th><td>" . Http::e($v) . '</td></tr>', array_keys($rows), $rows)) . '</table></div>');
    }
}
