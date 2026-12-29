<?php
namespace App;

use App\Pay\Store;

/** What the admin area shows. Reads only; changes go through Admin::act. */
final class AdminPages
{
    public const CONTENT = [
        'signups_open' => ['New sign-ups', 'choice', ['1' => 'Open', '0' => 'Closed, except addresses in ALLOWED_EMAILS']],
        'approval_needed' => ['Approval', 'choice', ['1' => 'I approve each new account', '0' => 'Everyone gets in. Only safe when videos are made in the isolated renderer (VPS)']],
        'announcement' => ['Announcement on the site and in the app. Empty hides it', 'text'],
        'intro_text' => ['First line on the app\'s sign-up screen', 'line'],
        'sample_video_url' => ['Sample video on that screen (https link to an MP4)', 'line'],
        'android_apk_url' => ['Android APK download page (https link, usually your GitHub Releases page). Empty hides the button', 'line'],
        'desktop_downloads_url' => ['Desktop apps release link (https, usually your GitHub Releases page ending in /releases/latest). Empty hides desktop downloads', 'line'],
        'ios_app_url' => ['iPhone and iPad App Store link (https). Empty shows coming soon', 'line'],
        'support_email' => ['Support email shown to customers, and where their replies go', 'line'],
        'alert_email' => ['Where alerts for you go. Empty: the first administrator', 'line'],
        'offer_title' => ['Name of our AI in the app', 'line'], 'offer_text' => ['What it says under that name', 'text'],
        'min_app_version' => ['Oldest app version that still works. Older ones are asked to update. Empty: all', 'line'],
        'hidden_looks' => ['Looks to hide (ids, separated by commas)', 'line'],
        'default_currency' => ['Currency shown first when we cannot tell', 'choice', ['USD' => 'US dollars', 'NGN' => 'Nigerian naira']],
        'faq' => ['Questions and answers. Question on one line, answer below, then an empty line. Empty: the built-in ones', 'long'],
        'terms' => ['Terms. Start a heading with #. Empty: the built-in draft', 'long'], 'privacy' => ['Privacy policy. Empty: the built-in draft', 'long'], 'refunds' => ['Refund policy. Empty: the built-in draft', 'long'],
    ];

    private const CSS = '*{box-sizing:border-box}body{font:15px/1.5 system-ui,sans-serif;margin:0;color:#10222c;background:#f1f7f7;display:grid;grid-template-columns:200px minmax(0,1fr);min-height:100vh}'
        . 'aside{background:#0a1626;color:#cfe3e4;padding:18px 10px}aside b{display:block;padding:0 10px 12px;color:#fff}aside .gh{display:block;padding:12px 10px 3px;color:#8fb3b8;font-size:12px;font-weight:600}aside .gh:hover{background:none}aside a{display:block;color:inherit;text-decoration:none;padding:7px 10px;border-radius:7px}aside a:hover{background:#12303f}aside a[aria-current]{background:#0e5b66;color:#fff}aside i{font-style:normal;float:right;background:#ffc857;color:#0a1626;border-radius:9px;padding:0 7px;font-size:13px}aside button{margin:16px 10px;background:none;color:inherit;box-shadow:inset 0 0 0 1px #48616b}'
        . 'main{padding:24px 28px 60px;max-width:1240px}h1{font-size:24px;margin:0 0 16px}h2{font-size:17px;margin:32px 0 10px}table{border-collapse:collapse;width:100%;background:#fff}td,th{border-bottom:1px solid #dbe8e8;padding:8px 10px;text-align:left;vertical-align:top;font-size:14px}th{color:#48616b;font-weight:600;white-space:nowrap}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}.wrap{overflow-x:auto;border:1px solid #dbe8e8;border-radius:10px;background:#fff}'
        . 'input,select,textarea{font:inherit;padding:7px 9px;border:1px solid #9bb7bb;border-radius:7px;max-width:100%;background:#fff;color:inherit}textarea{width:100%;min-height:80px}textarea.long{min-height:260px}label{display:block;margin:12px 0}label.in{display:inline-block;margin:6px 14px 6px 0}button{font:inherit;background:#0e5b66;color:#fff;border:0;border-radius:7px;padding:8px 15px;cursor:pointer}button.plain{background:#fff;color:#0e5b66;box-shadow:inset 0 0 0 1px #0e5b66}button.risk{background:#a3271c}form.row{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0}a{color:#0b5a66}:focus-visible{outline:3px solid #ffc857;outline-offset:1px}'
        . '.stats{display:flex;flex-wrap:wrap;background:#fff;border:1px solid #dbe8e8;border-radius:10px}.stats div{padding:14px 22px;border-right:1px solid #dbe8e8;flex:1 0 130px}.stats span{display:block;color:#48616b;font-size:13px}.stats strong{font-size:23px;font-variant-numeric:tabular-nums}.said{background:#d6f3e5;padding:10px 14px;border-radius:8px;margin-bottom:16px}.warn{background:#fff0c9;padding:10px 14px;border-radius:8px;margin:0 0 10px}.box{background:#fff;border:1px solid #dbe8e8;border-radius:10px;padding:16px 20px;margin:0 0 14px}.box h2{margin-top:0}pre{background:#0a1626;color:#dff3f0;padding:14px;border-radius:8px;overflow:auto;max-height:480px;font-size:13px;white-space:pre-wrap}.mute{color:#48616b}.bad{color:#a3271c}.ok{color:#0b7350}.meter{background:#dbe8e8;border-radius:4px;height:8px;width:130px;display:inline-block;overflow:hidden}.meter i{display:block;height:8px;background:#0e5b66}.meter i.hot{background:#c4541a}summary{cursor:pointer;font-weight:600}.chart{background:#fff;border:1px solid #dbe8e8;border-radius:10px;padding:14px}.chart svg{width:100%;height:150px;display:block}'
        . '.todo{list-style:none;margin:0 0 8px;padding:0}.todo li{background:#fff;border:1px solid #dbe8e8;border-left:4px solid #c4541a;border-radius:8px;margin:0 0 8px}.todo a{display:block;padding:12px 16px;text-decoration:none;color:inherit}.todo a:hover{background:#f1f7f7}.news{background:#0e5b66;color:#fff;padding:10px 16px;border-radius:8px;margin:8px 0}'
        . '.sbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:12px 0}.sgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px;margin:14px 0}.scard{background:#fff;border:1px solid #dbe8e8;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}.scard.off{opacity:.68}.sprev{aspect-ratio:9/16;max-height:240px;width:100%;background:#0a1626;display:flex;align-items:center;justify-content:center;overflow:hidden}.sprev video,.sprev img{width:100%;height:100%;object-fit:cover;display:block}.sswatch{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px;text-align:center}.sdots{display:flex;gap:6px}.sdots i{display:block;width:22px;height:22px;border-radius:999px;border:1px solid rgba(255,255,255,.35)}.sbody{padding:10px 12px;display:flex;flex-direction:column;gap:6px;flex:1}.smeta{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px}.sbadge{background:#e4f2f2;color:#0e5b66;border-radius:999px;padding:2px 8px;font-weight:600}.sbadge.film{background:#0e5b66;color:#fff}.sbadge.pic{background:#fff0c9;color:#7a4e00}.stitle{font-weight:700;font-size:15px}.sblurb{font-size:13px;color:#48616b;flex:1}.schecks{border-top:1px solid #e6efef;padding-top:8px;display:flex;flex-direction:column;gap:4px}.schecks label{margin:0;font-size:13px;display:flex;align-items:center;gap:6px;cursor:pointer}.schecks label.dis{color:#7a9096;cursor:not-allowed}'
        . '@media(max-width:760px){body{display:block}aside{display:flex;flex-wrap:wrap;gap:2px;padding:8px}aside b,aside form{display:none}aside .g{display:contents}aside .gh{order:1;color:inherit;font-size:14px;padding:8px 10px;font-weight:400}aside .g.on .gh{background:#0e5b66;color:#fff}aside .pages{display:none}aside .g.on .pages{display:flex;order:2;width:100%;overflow-x:auto;border-top:1px solid #24424e;padding-top:4px;margin-top:4px}aside .g.solo .pages{display:none}aside a{white-space:nowrap}main{padding:16px}input,select,button{min-height:42px}}';

    private static function e(mixed $s): string
    {
        return Http::e($s);
    }

    private static function page(array $me, string $title, string $body, string $at = ''): void
    {
        header('Content-Type: text/html; charset=utf-8');
        header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
        $waiting = ['/admin/approvals' => self::waiting(), '/admin/support' => (int) Db::value('SELECT COUNT(*) FROM reports WHERE resolved = 0')];
        $now = $at ?: Http::path();
        $may = fn (string $p) => $me['role'] === 'admin' || Admin::MENU[$p][1];
        $link = fn (string $p, string $label, string $class = '') => '<a' . ($class ? " class=\"$class\"" : '') . ' href="' . Admin::url($p) . '"' . ($now === $p && $class === '' ? ' aria-current="page"' : '') . '>' . $label . (($waiting[$p] ?? 0) ? "<i>{$waiting[$p]}</i>" : '') . '</a>';
        $nav = '';
        foreach (Admin::GROUPS as $group => $pages) {
            $pages = array_values(array_filter($pages, $may));
            if (!$pages) {
                continue;
            }
            $solo = count($pages) === 1 && Admin::MENU[$pages[0]][0] === $group;
            $nav .= '<div class="g' . (in_array($now, $pages, true) ? ' on' : '') . ($solo ? ' solo' : '') . '">' . $link($pages[0], $group, 'gh') . '<div class="pages">'
                . ($solo ? '' : implode('', array_map(fn ($p) => $link($p, Admin::MENU[$p][0]), $pages))) . '</div></div>';
        }
        $said = is_string($_GET['said'] ?? null) ? '<div class="said" role="status">' . self::e(mb_substr($_GET['said'], 0, 300)) . '</div>' : '';
        echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . self::e($title) . ' | Admin</title><style>' . self::CSS . '</style></head><body><aside><b>Studio admin</b>' . $nav . self::form($me, 'logout', '<button>Sign out</button>') . '</aside><main><h1>' . self::e($title) . '</h1>' . $said . $body . '</main></body></html>';
    }

    private static function form(array $me, string $action, string $inner, bool $row = false): string
    {
        return '<form method="post"' . ($row ? ' class="row"' : '') . ' action="' . Admin::url("/admin/$action") . '"><input type="hidden" name="csrf" value="' . self::e($me['csrf']) . '">' . $inner . '</form>';
    }

    private static function hid(string $k, mixed $v): string
    {
        return "<input type=\"hidden\" name=\"$k\" value=\"" . self::e($v) . '">';
    }

    private static function get(string $k): string
    {
        return is_string($_GET[$k] ?? null) ? mb_substr($_GET[$k], 0, 100) : '';
    }

    /** A LIKE pattern for what was typed, with % and _ taken literally. */
    private static function like(string $q): string
    {
        return '%' . addcslashes($q, '%_\\') . '%';
    }

    /**
     * One page of a list, cut by the database, with the links to the others.
     * @return array{0: array, 1: string} rows and the line under the table
     */
    private static function paged(string $select, string $from, array $args, string $order, string $param = 'p', int $per = 50): array
    {
        $total = (int) Db::value("SELECT COUNT(*) FROM $from", $args);
        $pages = max(1, (int) ceil($total / $per));
        $at = min($pages, max(1, (int) self::get($param)));
        $rows = Db::all("SELECT $select FROM $from ORDER BY $order LIMIT $per OFFSET " . ($at - 1) * $per, $args);
        if ($pages === 1) {
            return [$rows, $total > 5 ? '<p class="mute">' . number_format($total) . ' in all.</p>' : ''];
        }
        $keep = array_filter($_GET, fn ($v, $k) => is_string($v) && $k !== 'said' && $k !== $param, ARRAY_FILTER_USE_BOTH);
        $link = fn (int $p, string $label) => '<a href="' . Admin::url(Http::path()) . '?' . self::e(http_build_query($keep + [$param => $p])) . "\">$label</a>";
        return [$rows, '<p>' . number_format(($at - 1) * $per + 1) . ' to ' . number_format(min($total, $at * $per)) . ' of ' . number_format($total) . ' &nbsp; ' . ($at > 1 ? $link($at - 1, 'Previous') : '<span class="mute">Previous</span>') . ' &nbsp; ' . ($at < $pages ? $link($at + 1, 'Next') : '<span class="mute">Next</span>') . '</p>'];
    }

    /** A search box, with a choice for each filter: [name => ['Any…', [value => label]]]. */
    private static function search(string $placeholder, array $filters = [], array $keep = []): string
    {
        $f = '<input name="q" type="search" aria-label="Search" placeholder="' . self::e($placeholder) . '" value="' . self::e(self::get('q')) . '">';
        foreach ($filters as $name => [$any, $options]) {
            $f .= ' ' . self::select($name, ['' => $any] + $options, self::get($name));
        }
        foreach ($keep as $name => $value) {
            $f .= self::hid($name, $value);
        }
        return '<form method="get" class="row">' . $f . ' <button>Show</button></form><br><br>';
    }

    /** Cells are HTML; a heading starting with "#" is a number column. */
    private static function table(array $head, array $rows, string $empty = 'Nothing here yet.'): string
    {
        if (!$rows) {
            return "<p class=\"mute\">$empty</p>";
        }
        $n = array_map(fn ($h) => str_starts_with($h, '#') ? ' class="n"' : '', $head);
        $out = '<div class="wrap"><table><tr>' . implode('', array_map(fn ($h, $c) => "<th$c>" . self::e(ltrim($h, '#')) . '</th>', $head, $n)) . '</tr>';
        foreach ($rows as $r) {
            $out .= '<tr>' . implode('', array_map(fn ($v, $c) => "<td$c>$v</td>", $r, $n)) . '</tr>';
        }
        return "$out</table></div>";
    }

    private static function stats(array $items): string
    {
        return '<div class="stats">' . implode('', array_map(fn ($k, $v) => '<div><span>' . self::e($k) . '</span><strong>' . self::e($v) . '</strong></div>', array_keys($items), $items)) . '</div>';
    }

    private static function meter(int $used, ?int $of): string
    {
        $pc = $of ? min(100, (int) round($used * 100 / $of)) : 0;
        return number_format($used) . ' of ' . ($of === null ? 'no cap' : number_format($of) . ' <span class="meter" title="' . $pc . '%"><i' . ($pc >= 80 ? ' class="hot"' : '') . " style=\"width:$pc%\"></i></span>");
    }

    private static function usd(int|float|string|null $micros): string
    {
        return '$' . number_format((float) $micros / 1e6, 2);
    }

    private static function select(string $name, array $options, string $now): string
    {
        return "<select name=\"$name\">" . implode('', array_map(fn ($k, $l) => '<option value="' . self::e($k) . '"' . ((string) $k === $now ? ' selected' : '') . '>' . self::e($l) . '</option>', array_keys($options), $options)) . '</select>';
    }

    private static function person(?int $id, ?string $email): string
    {
        return $id ? '<a href="' . Admin::url("/admin/customers/$id") . '">' . self::e($email) . '</a>' : self::e($email ?? 'deleted');
    }

    private static function waiting(): int
    {
        return (int) Db::value("SELECT COUNT(*) FROM users WHERE approval = 'pending' AND verified_at IS NOT NULL");
    }

    /** One bar a day. Hover shows the day and the amount; the table below it holds the same numbers. */
    private static function days(array $byDay, int $days, callable $show): string
    {
        $max = max(1, ...array_values($byDay) ?: [1]);
        $w = 1000 / $days;
        $bars = '';
        for ($i = 0; $i < $days; $i++) {
            $d = gmdate('Y-m-d', time() - ($days - 1 - $i) * 86400);
            $v = $byDay[$d] ?? 0;
            $h = $v ? max(2, $v / $max * 118) : 0;
            $bars .= sprintf('<g><title>%s: %s</title><rect x="%.1f" y="0" width="%.1f" height="130" fill="transparent"/><rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="#0e5b66"/></g>', $d, self::e($show($v)), $i * $w, $w, $i * $w + $w * .12, 128 - $h, $w * .76, $h);
        }
        return '<div class="chart"><span class="mute">Highest day: ' . self::e($show($max)) . '</span><svg viewBox="0 0 1000 130" preserveAspectRatio="none" role="img" aria-label="Use per day"><line x1="0" x2="1000" y1="129" y2="129" stroke="#9bb7bb"/>' . $bars . '</svg><span class="mute">' . gmdate('j M', time() - ($days - 1) * 86400) . '</span><span class="mute" style="float:right">Today</span></div>';
    }

    // ---------- pages

    public static function overview(array $me): void
    {
        $boss = $me['role'] === 'admin';
        $month = gmdate('Y-m-01');
        $h = Watch::health();
        $todo = [];
        $need = function (int $n, string $one, string $many, string $to) use (&$todo) {
            if ($n) {
                $todo[] = [$n === 1 ? $one : sprintf($many, $n), $to];
            }
        };
        if (!$h['worker']) {
            $todo[] = ['The worker has not run in the last 10 minutes, so no videos are being made. Check the cron job.', '/admin/jobs'];
        }
        $need(self::waiting(), '1 new account waits for your approval', '%d new accounts wait for your approval', '/admin/approvals');
        $need((int) Db::value('SELECT COUNT(*) FROM reports WHERE resolved = 0'), '1 message needs an answer', '%d messages need an answer', '/admin/support');
        $need(array_sum(array_column(self::failedGroups(), 'n')), '1 failed video has not been tried again', '%d failed videos have not been tried again', '/admin/jobs');
        if ($boss) {
            $need((int) Db::value("SELECT COUNT(*) FROM subscriptions WHERE status = 'past_due'"), '1 payment is overdue', '%d payments are overdue', '/admin/customers?plan=overdue');
            if (Settings::get('approval_needed') !== '1' && Env::get('RENDER_MODE', 'local') === 'local') {
                $todo[] = ['Approval is off, but videos are made on this server without isolation. Turn approval back on, or move to the VPS first.', '/admin/content'];
            }
            $unpriced = Db::all("SELECT DISTINCT model FROM usage_events WHERE source = 'ours' AND cost_micros = 0 AND input_tokens > 0 AND provider <> 'mock' AND created_at >= ?", [$month]);
            if ($unpriced) {
                $todo[] = ['AI cost is incomplete: no price for ' . implode(', ', array_column($unpriced, 'model')) . '.', '/admin/ai'];
            }
        }
        $need((int) Db::value("SELECT COUNT(*) FROM users WHERE ai_mode = 'own' AND ai_key_error IS NOT NULL"), "1 customer's own AI key is being refused", "%d customers' own AI keys are being refused", '/admin/customers?ai=key');
        if (!Db::value('SELECT totp_secret FROM users WHERE id = ?', [$me['id']])) {
            $todo[] = ['Your admin sign-in uses only a password. Turn on two-step sign-in.', '/admin/security'];
        }
        $body = $todo ? '<ul class="todo">' . implode('', array_map(fn ($t) => '<li><a href="' . Admin::url($t[1]) . '">' . self::e($t[0]) . '</a></li>', $todo)) . '</ul>' : '<p class="box">Nothing needs you right now.</p>';

        $jobs = Db::row("SELECT SUM(j.state = 'queued') q, SUM(j.state = 'running') r, "
            . "SUM(j.state = 'done' AND j.created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY) good, "
            . "SUM(j.state = 'error' AND j.error NOT LIKE 'Cancelled%' AND j.created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY AND u.ai_mode = 'ours') bad_ours, "
            . "SUM(j.state = 'error' AND j.error NOT LIKE 'Cancelled%' AND j.created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY AND u.ai_mode = 'own') bad_own FROM jobs j JOIN users u ON u.id = j.user_id");
        $body .= '<h2>Videos, last 24 hours</h2>' . self::stats(['Waiting' => (int) $jobs['q'], 'Being made' => (int) $jobs['r'], 'Finished steps' => (int) $jobs['good'], 'Failed, on our AI' => (int) $jobs['bad_ours'], 'Failed, on own AI' => (int) $jobs['bad_own'], 'Longest wait now' => $h['waitMinutes'] . ' min']);

        if ($boss) {
            $money = fn (string $family, string $since) => implode(' + ', array_map(fn ($r) => Money::show((int) $r['s'], $r['currency']), Db::all(
                "SELECT y.currency, SUM(y.amount) s FROM payments y LEFT JOIN plans p ON p.id = y.plan_id WHERE y.status = 'paid' AND y.live = 1 AND COALESCE(p.family, 'ours') = ? AND y.paid_at >= ? GROUP BY y.currency", [$family, $since]))) ?: '0';
            $paying = fn (string $family) => (int) Db::value("SELECT COUNT(*) FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.status = 'active' AND s.provider <> 'gift' AND p.family = ?", [$family]);
            $body .= '<h2>Money, this month</h2>' . self::table(['', 'With our AI', 'Own AI'], [
                ['Received this month', $money('ours', $month), $money('own', $month)],
                ['Received, all time', $money('ours', '2000-01-01'), $money('own', '2000-01-01')],
                ['Paying customers', $paying('ours'), $paying('own')],
                ['AI cost to us this month', self::usd(Db::value("SELECT COALESCE(SUM(cost_micros), 0) FROM usage_events WHERE source = 'ours' AND created_at >= ?", [$month])), 'none: they pay their AI company'],
            ]);
        }

        $step = function (string $extra, ?int $days) {
            return (int) Db::value("SELECT COUNT(*) FROM users u WHERE u.role = 'user'" . ($days ? " AND u.created_at > UTC_TIMESTAMP() - INTERVAL $days DAY" : '') . $extra);
        };
        $funnel = [];
        foreach ([
            'Signed up' => '',
            'Let in' => " AND u.approval = 'approved' AND u.verified_at IS NOT NULL",
            'Had a script written' => ' AND EXISTS (SELECT 1 FROM usage_events e WHERE e.user_id = u.id)',
            'Finished a video' => ' AND EXISTS (SELECT 1 FROM renders r WHERE r.user_id = u.id)',
            'Paid' => " AND EXISTS (SELECT 1 FROM payments y WHERE y.user_id = u.id AND y.status = 'paid' AND y.live = 1)",
        ] as $label => $where) {
            $row = [$label];
            foreach ([30, null] as $days) {
                $all = $step('', $days);
                $n = $step($where, $days);
                $row[] = number_format($n) . ($all && $label !== 'Signed up' ? ' <span class="mute">' . round($n * 100 / $all) . '%</span>' : '');
            }
            $funnel[] = $row;
        }
        $body .= '<h2>From sign-up to paying</h2>' . self::table(['Step', '#Signed up in 30 days', '#Everyone'], $funnel);
        $body .= '<h2>Our AI this month</h2><p>' . self::meter(Ai::used(), (int) Settings::get('global_monthly_cap')) . ' tokens</p><p class="mute">Version ' . self::e($h['version']) . ', ' . self::e(Env::get('HOSTING_PROFILE', 'cpanel')) . ' profile.</p>';
        self::page($me, 'Today', $body);
    }

    /** Failures from the last week that nobody has tried again. */
    private const UNSOLVED = "j.state = 'error' AND j.created_at > UTC_TIMESTAMP() - INTERVAL 7 DAY AND j.error NOT LIKE 'Cancelled%' AND j.error <> 'Account suspended' "
        . 'AND NOT EXISTS (SELECT 1 FROM jobs k WHERE k.user_id = j.user_id AND k.slug = j.slug AND k.stage = j.stage AND k.id > j.id)';

    private static function failedGroups(): array
    {
        return Db::all("SELECT j.stage, COALESCE(j.error, '') error, COUNT(*) n, COUNT(DISTINCT j.user_id) who, MAX(j.id) last FROM jobs j WHERE " . self::UNSOLVED . " GROUP BY j.stage, COALESCE(j.error, '') ORDER BY n DESC, last DESC LIMIT 30");
    }

    public static function failed(string $stage, string $error): array
    {
        return Db::all("SELECT j.* FROM jobs j WHERE j.stage = ? AND COALESCE(j.error, '') = ? AND " . self::UNSOLVED . ' ORDER BY j.id LIMIT 200', [$stage, $error]);
    }

    public static function approvals(array $me): void
    {
        $like = self::like(self::get('q'));
        $list = fn (string $state, string $param) => self::paged('*', 'users WHERE approval = ? AND verified_at IS NOT NULL AND (email LIKE ? OR name LIKE ?)', [$state, $like, $like], 'id', $param);
        $row = fn ($u, $actions) => [self::e($u['name']), self::person((int) $u['id'], $u['email']), $u['google_sub'] ? 'Google' : 'Email', self::e($u['created_at']), implode(' ', array_map(fn ($a) => self::form($me, $a[0], self::hid('id', $u['id']) . "<button class=\"{$a[2]}\">{$a[1]}</button>", true), $actions))];
        [$pending, $more] = $list('pending', 'p');
        [$declined, $moreDeclined] = $list('declined', 'd');
        $all = count($pending) > 1 ? '<p>' . self::form($me, 'approve', implode('', array_map(fn ($u) => self::hid('ids[]', $u['id']), $pending)) . '<button class="plain">Approve these ' . count($pending) . '</button>') . '</p>' : '';
        $new = (int) Db::value("SELECT COUNT(*) FROM users WHERE verified_at IS NULL AND approval = 'pending'");
        self::page($me, 'Approvals', '<p>People who confirmed their email and wait to be let in. They get an email either way.' . (Settings::get('approval_needed') === '1' ? '' : ' <b>Approval is off</b>, so new people get in by themselves.') . '</p>' . self::search('Name or email')
            . self::table(['Name', 'Email', 'Signed up with', 'Since', ''], array_map(fn ($u) => $row($u, [['approve', 'Approve', ''], ['decline', 'Decline', 'plain']]), $pending), 'Nobody is waiting.') . $more . $all
            . ($new ? "<p class=\"mute\">$new more signed up but have not confirmed their email.</p>" : '')
            . '<h2>Declined</h2>' . self::table(['Name', 'Email', 'Signed up with', 'Since', ''], array_map(fn ($u) => $row($u, [['approve', 'Approve after all', 'plain']]), $declined), 'None.') . $moreDeclined);
    }

    public static function customers(array $me): void
    {
        $like = self::like(self::get('q'));
        $filters = [
            'ai' => ['Any AI', ['ours' => ['On our AI', "u.ai_mode = 'ours'"], 'own' => ['On own AI', "u.ai_mode = 'own'"], 'key' => ['Key refused', "u.ai_mode = 'own' AND u.ai_key_error IS NOT NULL"]]],
            'plan' => ['Any plan', ['free' => ['Free', 's.id IS NULL'], 'paid' => ['Paid or given', 's.id IS NOT NULL'], 'overdue' => ['Payment overdue', "s.status = 'past_due'"]]],
            'state' => ['Any state', ['waiting' => ['Waiting for approval', "u.approval = 'pending' AND u.verified_at IS NOT NULL"], 'suspended' => ['Suspended', 'u.suspended = 1']]],
        ];
        $where = '(u.email LIKE ? OR u.name LIKE ?)';
        foreach ($filters as $key => [, $options]) {
            $where .= isset($options[self::get($key)]) ? " AND {$options[self::get($key)][1]}" : '';
        }
        [$rows, $more] = self::paged(
            "u.*, p.name plan, s.status, (SELECT COALESCE(SUM(input_tokens + output_tokens), 0) FROM usage_events e WHERE e.user_id = u.id AND e.created_at >= DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01')) tokens, (SELECT COUNT(*) FROM renders r WHERE r.user_id = u.id) videos",
            "users u LEFT JOIN subscriptions s ON s.user_id = u.id AND s.status <> 'ended' LEFT JOIN plans p ON p.id = s.plan_id WHERE $where", [$like, $like], 'u.id DESC');
        self::page($me, 'Customers', self::search('Name or email', array_map(fn ($f) => [$f[0], array_map(fn ($o) => $o[0], $f[1])], $filters))
            . self::table(['Customer', 'Plan', 'AI', '#Tokens this month', '#Videos ever', 'Last seen', 'State'], array_map(fn ($u) => [
                self::person((int) $u['id'], $u['email']) . '<br><span class="mute">' . self::e($u['name']) . '</span>', self::e($u['plan'] ?? 'Free') . ($u['status'] === 'past_due' ? ' <span class="bad">overdue</span>' : ''),
                $u['ai_mode'] === 'own' ? 'Own ' . self::e($u['ai_provider']) . ($u['ai_key_error'] ? ' <span class="bad">key refused</span>' : '') : 'Ours',
                number_format((int) $u['tokens']), (int) $u['videos'], self::e($u['last_seen_at'] ?? 'never'),
                $u['suspended'] ? '<span class="bad">Suspended</span>' : (!$u['verified_at'] ? 'Email not confirmed' : ($u['approval'] === 'approved' ? ($u['role'] === 'user' ? 'Open' : ucfirst($u['role'])) : ucfirst($u['approval']))),
            ], $rows), 'Nobody matches.') . $more);
    }

    /** Which AI writes for them, whether their key works (the key itself is never shown), and every change. */
    private static function aiBox(array $u): string
    {
        $name = fn (string $ai) => $ai === 'own' ? 'own AI' : 'our AI';
        if ($u['ai_mode'] === 'own') {
            $company = Ai::PROVIDERS[$u['ai_provider'] ?? '']['label'] ?? 'no company chosen';
            $key = !$u['ai_key'] ? '<span class="bad">No key added.</span>' : ($u['ai_key_error'] ? '<span class="bad">Key refused: ' . self::e($u['ai_key_error']) . '</span>' : '<span class="ok">Key saved and working</span>');
            $now = "<p>Own AI, " . self::e($company) . ($u['ai_model'] ? ', ' . self::e($u['ai_model']) : '') . ". $key" . ($u['ai_key_at'] ? ' <span class="mute">Last checked ' . self::e($u['ai_key_at']) . '.</span>' : '') . '</p>';
        } else {
            $now = '<p>Our AI.</p>';
        }
        $next = $u['next_ai'] ? '<p>Changes to ' . $name($u['next_ai']) . ' when the paid time ends.</p>' : '';
        [$history, $more] = self::paged('*', 'ai_switches WHERE user_id = ?', [$u['id']], 'id DESC', 'sp', 10);
        return '<div class="box"><h2>AI</h2>' . $now . $next . self::table(['When', 'From', 'To', 'Plan', 'Why'], array_map(fn ($r) => [self::e($r['created_at']), $name($r['from_ai']), $name($r['to_ai']), self::e($r['plan_code']), self::e($r['how'])], $history), 'No changes of AI yet.') . $more . '</div>';
    }

    public static function customer(array $me, int $id): void
    {
        $u = Db::row('SELECT * FROM users WHERE id = ?', [$id]) ?? throw new HttpError(404, 'No such customer');
        $boss = $me['role'] === 'admin';
        $l = Plan::limits($u);
        $s = $l['sub'];
        $hid = self::hid('id', $id);
        $body = self::stats(['Plan' => $l['plan']['name'] . ($l['plan']['family'] === 'own' ? ' (own AI)' : ''), 'Videos this month' => $l['videosUsed'] . ' of ' . ($l['videos'] ?? 'no cap'), 'Extra videos' => $l['creditVideos'], 'Extra tokens' => number_format($l['creditTokens']), 'Space used' => round(Engine::dirSize(Engine::userDir($id)) / 1048576) . ' MB'])
            . '<p>Tokens since ' . Plan::day($l['from']) . ': ' . self::meter($l['tokensUsed'], $l['tokens']) . '</p>'
            . '<p class="mute">' . self::e($u['name']) . '. Joined ' . self::e($u['created_at']) . ', last seen ' . self::e($u['last_seen_at'] ?? 'never') . '. Account ' . self::e($u['approval']) . ($u['suspended'] ? ', <b class="bad">suspended</b>' : '') . '.</p>';
        if ($s) {
            $body .= '<div class="box"><h2>Subscription</h2><p>' . self::e($l['plan']['name']) . ', ' . ($s['provider'] === 'gift' ? 'given by us' : Money::show((int) $s['amount'], $s['currency']) . " a {$s['period']} through " . self::e($s['provider'])) . '. ' . ($s['status'] === 'past_due' ? '<b class="bad">Payment overdue.</b> ' : '') . ($s['cancel_at_end'] ? 'Ends' : 'Renews') . ' on ' . Plan::day($s['period_end']) . '.</p>' . ($boss && !$s['cancel_at_end'] && !isset(Store::LABELS[$s['provider']]) ? self::form($me, 'cancel-plan', $hid . '<button class="plain">Stop renewing</button>') : '') . '</div>';
        }
        $body .= self::aiBox($u);
        if ($boss) {
            $plans = array_column(Db::all('SELECT id, CONCAT(name, IF(family = \'own\', \' (own AI)\', \'\')) n FROM plans WHERE is_free = 0 ORDER BY family, sort'), 'n', 'id');
            $body .= '<div class="box"><h2>Change limits</h2>' . self::form($me, 'credits', $hid . '<label class="in">Add tokens <input name="tokens" size="10" value="0"></label><label class="in">Add videos <input name="videos" size="4" value="0"></label><label class="in">Why <input name="reason" size="30" required></label><button>Add</button>')
                . self::form($me, 'allowance', $hid . '<label class="in">Monthly token cap for this customer (empty: from the plan) <input name="allowance" size="12" value="' . self::e($u['token_allowance']) . '"></label><button>Save cap</button>')
                . (!$s || $s['provider'] === 'gift' ? self::form($me, 'gift', $hid . '<label class="in">Give a plan ' . self::select('plan', $plans, '') . '</label><label class="in">for <input name="months" size="3" value="1"> months</label><button>Give</button>') : '') . '</div>';
        }
        $all = fn (string $page, string $label) => '<p><a href="' . Admin::url("/admin/$page") . '?' . self::e(http_build_query(['q' => $u['email']])) . "\">$label</a></p>";
        if ($boss) {
            [$rows, $more] = self::paged('*', 'payments WHERE user_id = ?', [$id], 'id DESC', 'yp', 10);
            $body .= '<h2>Payments</h2>' . self::paymentRows($me, $rows) . $more . ($rows ? $all('payments', 'Search all payments') : '');
        }
        [$rows, $more] = self::paged('j.*, u.email', 'jobs j JOIN users u ON u.id = j.user_id WHERE j.user_id = ?', [$id], 'j.id DESC', 'jp', 10);
        $body .= '<h2>Jobs</h2>' . self::jobRows($rows) . $more . ($rows ? $all('jobs', 'Search and filter their jobs') : '');
        $from = 'usage_events WHERE user_id = ? AND created_at >= ? GROUP BY slug, source';
        [$rows, $more] = self::paged('slug, source, n, t, c', "(SELECT slug, source, COUNT(*) n, SUM(input_tokens + output_tokens) t, SUM(cost_micros) c FROM $from) x", [$id, $l['from']], 't DESC', 'up', 10);
        $body .= '<h2>AI use this month, by video</h2>' . self::table(['Video', 'Paid by', '#Calls', '#Tokens', '#Cost'], array_map(fn ($r) => [self::e($r['slug'] ?: 'other'), $r['source'] === 'ours' ? 'Us' : 'Customer', $r['n'], number_format((int) $r['t']), self::usd($r['c'])], $rows)) . $more;
        [$rows, $more] = self::paged('*', 'credits WHERE user_id = ?', [$id], 'id DESC', 'cp', 10);
        $body .= '<h2>Credits</h2>' . self::table(['When', '#Tokens', '#Videos', 'Why'], array_map(fn ($c) => [self::e($c['created_at']), number_format((int) $c['tokens']), (int) $c['videos'], self::e($c['reason'])], $rows), 'None.') . $more;
        [$rows, $more] = self::paged('*', 'notes WHERE user_id = ?', [$id], 'id DESC', 'np', 10);
        $body .= '<h2>Notes</h2>' . implode('', array_map(fn ($n) => '<div class="box">' . nl2br(self::e($n['body'])) . '<br><span class="mute">' . self::e($n['author']) . ', ' . self::e($n['created_at']) . '</span></div>', $rows)) . $more
            . self::form($me, 'note', $hid . '<textarea name="body" maxlength="2000" aria-label="New note" placeholder="Only staff see notes"></textarea><button>Add note</button>');
        if ($boss && $id !== (int) $me['id']) {
            $body .= '<h2>Access</h2>' . self::form($me, 'suspend', $hid . self::hid('on', $u['suspended'] ? 0 : 1) . '<button class="' . ($u['suspended'] ? '' : 'risk') . '">' . ($u['suspended'] ? 'Restore account' : 'Suspend account') . '</button>');
        }
        self::page($me, $u['email'], $body, '/admin/customers');
    }

    private static function jobRows(array $rows): string
    {
        return self::table(['#', 'Customer', 'Video', 'Step', 'State', 'Created', '#Seconds', 'Problem'], array_map(fn ($j) => [
            '<a href="' . Admin::url("/admin/jobs/{$j['id']}") . "\">#{$j['id']}</a>", self::person((int) $j['user_id'], $j['email']), self::e($j['slug']), self::e($j['stage']), $j['state'] === 'error' ? '<span class="bad">failed</span>' : self::e($j['state']), self::e($j['created_at']),
            $j['started_at'] && $j['ended_at'] ? strtotime($j['ended_at']) - strtotime($j['started_at']) : '', self::e($j['error']),
        ], $rows));
    }

    public static function jobs(array $me): void
    {
        $states = ['queued' => 'Waiting', 'running' => 'Being made', 'done' => 'Done', 'error' => 'Failed'];
        $stages = array_column(Db::all('SELECT DISTINCT stage FROM jobs ORDER BY stage'), 'stage');
        $state = isset($states[self::get('state')]) ? self::get('state') : '';
        $stage = in_array(self::get('stage'), $stages, true) ? self::get('stage') : '';
        $like = self::like(self::get('q'));
        [$rows, $more] = self::paged('j.*, u.email', 'jobs j JOIN users u ON u.id = j.user_id WHERE (u.email LIKE ? OR j.slug LIKE ?)' . ($state ? ' AND j.state = ?' : '') . ($stage ? ' AND j.stage = ?' : ''),
            [$like, $like, ...($state ? [$state] : []), ...($stage ? [$stage] : [])], 'j.id DESC');
        $speed = Db::all("SELECT stage, COUNT(*) n, AVG(TIMESTAMPDIFF(SECOND, started_at, ended_at)) a, MAX(TIMESTAMPDIFF(SECOND, started_at, ended_at)) m FROM jobs WHERE state = 'done' AND ended_at > UTC_TIMESTAMP() - INTERVAL 7 DAY GROUP BY stage ORDER BY a DESC");
        $groups = self::failedGroups();
        $grouped = $groups && ($state === '' || $state === 'error') && $stage === '' && self::get('q') === '' ? '<h2>Failed this week, not tried again</h2>' . self::table(['Step', 'What went wrong', '#Videos', '#Customers', ''], array_map(fn ($g) => [
            self::e($g['stage']), '<a href="' . Admin::url("/admin/jobs/{$g['last']}") . '">' . self::e($g['error'] ?: 'No reason given') . '</a>', $g['n'], $g['who'],
            self::form($me, 'retry-group', self::hid('stage', $g['stage']) . self::hid('error', $g['error']) . '<button class="plain">Start ' . ($g['n'] > 1 ? "all {$g['n']}" : 'it') . ' again</button>', true),
        ], $groups)) . '<h2>Every step</h2>' : '';
        self::page($me, 'Jobs', $grouped . self::search('Email or video', ['state' => ['Any state', $states], 'stage' => ['Any step', array_combine($stages, $stages)]]) . self::jobRows($rows) . $more
            . '<h2>How long steps took, last 7 days</h2>' . self::table(['Step', '#Finished', '#Average seconds', '#Longest'], array_map(fn ($r) => [self::e($r['stage']), $r['n'], round((float) $r['a']), $r['m']], $speed)));
    }

    public static function job(array $me, int $id): void
    {
        $j = Db::row('SELECT j.*, u.email FROM jobs j JOIN users u ON u.id = j.user_id WHERE j.id = ?', [$id]) ?? throw new HttpError(404, 'No such job');
        $live = in_array($j['state'], ['queued', 'running'], true);
        $ai = Db::all('SELECT provider, model, counted, charged, COUNT(*) n, SUM(input_tokens) i, SUM(output_tokens) o, SUM(cost_micros) c FROM usage_events WHERE job_id = ? GROUP BY provider, model, counted, charged', [$id]);
        self::page($me, "Job #$id", self::jobRows([$j]) . '<p class="mute">Made by ' . self::e($j['worker'] ?? 'nobody yet') . '. Started ' . self::e($j['started_at'] ?? 'not yet') . ', ended ' . self::e($j['ended_at'] ?? 'not yet') . '.</p><p>'
            . ($live ? self::form($me, 'cancel-job', self::hid('id', $id) . '<button class="risk">Cancel</button>') : self::form($me, 'retry-job', self::hid('id', $id) . '<button>Start again</button>')) . '</p>'
            . '<h2>AI calls</h2>' . self::table(['Model', '#Calls', '#Tokens in', '#Tokens out', '#Cost', 'Notes'], array_map(fn ($r) => [self::e("{$r['provider']} {$r['model']}"), $r['n'], number_format((int) $r['i']), number_format((int) $r['o']), self::usd($r['c']), ($r['charged'] ? '' : 'Not charged to the customer. ') . ($r['counted'] ? '' : 'Size not reported.')], $ai), 'None.')
            . '<h2>Log</h2><pre>' . self::e($j['log'] ?: 'Empty') . '</pre>', '/admin/jobs');
    }

    public static function support(array $me): void
    {
        $like = self::like(self::get('q'));
        $state = ['open' => ' AND resolved = 0', 'done' => ' AND resolved = 1'][self::get('state')] ?? '';
        $kind = ['support' => " AND kind = 'support'", 'report' => " AND kind = 'report'"][self::get('kind')] ?? '';
        [$rows, $more] = self::paged('*', "reports WHERE (email LIKE ? OR body LIKE ? OR slug LIKE ?)$state$kind", [$like, $like, $like], 'resolved, id DESC', 'p', 20);
        $body = '';
        foreach ($rows as $r) {
            $body .= '<div class="box"><p><b>' . ($r['kind'] === 'report' ? 'Reported content' : 'Support') . '</b> from ' . self::person($r['user_id'] === null ? null : (int) $r['user_id'], $r['email']) . ' <span class="mute">' . self::e($r['created_at']) . ($r['slug'] !== '' ? ', video ' . self::e($r['slug']) : '') . '</span></p><p>' . nl2br(self::e($r['body'])) . '</p>'
                . ($r['details'] ? '<details><summary>What the app sent along</summary><pre>' . self::e($r['details']) . '</pre></details>' : '')
                . ($r['reply'] ? '<p class="mute">We answered: ' . nl2br(self::e($r['reply'])) . '</p>' : '')
                . ($r['resolved'] ? '<span class="ok">Done</span>' : ($r['email'] ? self::form($me, 'reply', self::hid('id', $r['id']) . '<textarea name="reply" required aria-label="Your answer" placeholder="Your answer. It is sent by email."></textarea><button>Send answer</button>') : '') . '<br>' . self::form($me, 'resolve', self::hid('id', $r['id']) . '<button class="plain">Mark done without an answer</button>')) . '</div>';
        }
        self::page($me, 'Support', self::search('Email, words or video', ['state' => ['Answered or not', ['open' => 'Needs an answer', 'done' => 'Done']], 'kind' => ['Any kind', ['support' => 'Support', 'report' => 'Reported content']]]) . ($body ?: '<p class="mute">No messages match.</p>') . $more);
    }

    private static function paymentRows(array $me, array $rows): string
    {
        return self::table(['When', 'Customer', 'For', '#Amount', 'State', 'Reference', ''], array_map(fn ($p) => [
            self::e($p['created_at']), self::person($p['user_id'] === null ? null : (int) $p['user_id'], $p['email']), self::e($p['description']) . ($p['kind'] === 'renew' ? ' (renewal)' : ''), Money::show((int) $p['amount'], $p['currency']),
            ($p['status'] === 'paid' ? '<span class="ok">Paid</span>' : ($p['status'] === 'failed' ? '<span class="bad">Failed</span>' : self::e(ucfirst($p['status'])))) . ($p['live'] ? '' : ' (test)') . ($p['error'] ? '<br><span class="mute">' . self::e($p['error']) . '</span>' : ''), '<span class="mute">' . self::e($p['reference']) . '</span>',
            match ($p['status']) {
                'paid' => '<details><summary>Refund</summary>' . self::form($me, 'refund', self::hid('id', $p['id']) . '<p>Sends the full amount back and ends what it paid for.</p><button class="risk">Refund ' . Money::show((int) $p['amount'], $p['currency']) . '</button>') . '</details>',
                'pending', 'failed' => self::form($me, 'check-payment', self::hid('id', $p['id']) . '<button class="plain">Check again</button>', true),
                default => '',
            },
        ], $rows));
    }

    public static function payments(array $me): void
    {
        $states = ['paid' => 'Paid', 'pending' => 'Pending', 'failed' => 'Failed', 'refunding' => 'Being refunded', 'refunded' => 'Refunded'];
        $status = isset($states[self::get('status')]) ? self::get('status') : '';
        [$rows, $more] = self::paged('*', 'payments WHERE (email LIKE ? OR reference = ?)' . ($status ? ' AND status = ?' : ''), [self::like(self::get('q')), self::get('q'), ...($status ? [$status] : [])], 'id DESC');
        $by = Db::all("SELECT DATE_FORMAT(paid_at, '%Y-%m') m, currency, COUNT(*) n, SUM(amount) s FROM payments WHERE status = 'paid' AND live = 1 GROUP BY m, currency ORDER BY m DESC LIMIT 24");
        self::page($me, 'Payments', self::search('Email or reference', ['status' => ['Any state', $states]]) . self::paymentRows($me, $rows) . $more . '<h2>By month</h2>' . self::table(['Month', '#Payments', '#Received'], array_map(fn ($r) => [self::e($r['m']), $r['n'], Money::show((int) $r['s'], $r['currency'])], $by), 'No live payments yet.'));
    }

    public static function plans(array $me): void
    {
        $prices = [];
        foreach (Db::all('SELECT * FROM prices') as $p) {
            $prices["{$p['item']}{$p['item_id']}{$p['period']}{$p['currency']}"] = number_format($p['amount'] / 100, 2, '.', '');
        }
        $products = [];
        foreach (Db::all('SELECT * FROM store_products') as $p) {
            $products["{$p['store']}{$p['plan_id']}{$p['period']}"] = $p['product_id'];
        }
        $in = fn (string $k, string $label, mixed $v, int $size = 9) => "<label class=\"in\">$label<br><input name=\"$k\" size=\"$size\" value=\"" . self::e($v) . '"></label>';
        $box = fn (string $k, string $label, bool $on) => "<label class=\"in\"><input type=\"checkbox\" name=\"$k\" value=\"1\"" . ($on ? ' checked' : '') . "> $label</label>";
        $price = fn (string $item, int $id, array $periods) => implode('', array_map(fn ($per) => implode('', array_map(fn ($c) => $in("price_{$per}_$c", ucfirst($per === 'once' ? 'price' : "per $per") . ", $c", $prices["$item$id$per$c"] ?? ''), array_keys(Money::CURRENCIES))), $periods));
        $form = function (array $p) use ($me, $in, $box, $price, $products) {
            $free = (bool) $p['is_free'];
            $id = (int) $p['id'];
            $stores = '';
            foreach ($free ? [] : Store::LABELS as $s => $label) {
                $stores .= $in("{$s}_month", "$label product, monthly", $products["$s{$id}month"] ?? '', 24) . $in("{$s}_year", "$label product, yearly", $products["$s{$id}year"] ?? '', 24);
            }
            return self::form($me, 'plan', self::hid('id', $id) . $in('name', 'Name', $p['name'], 16) . $in('blurb', 'One line about it', $p['blurb'], 50) . $in('sort', 'Order', $p['sort'], 3) . ($id ? '' : '<label class="in">Family<br>' . self::select('family', ['ours' => 'With our AI', 'own' => 'Bring your own AI'], 'ours') . '</label>')
                . '<br>' . $in('videos', 'Videos a month (empty: no cap)', $p['videos'], 6) . $in('tokens', 'Tokens a month (empty: no cap)', $p['tokens'], 12) . $in('max_seconds', 'Longest video, seconds', $p['max_seconds'], 5) . '<br>'
                . $in('storage_mb', 'Space, MB', $p['storage_mb'], 7) . $in('projects', 'Videos they can keep', $p['projects'], 5) . $in('retention_days', 'Days videos are kept', $p['retention_days'], 5) . $in('priority', 'Place in the queue (higher goes first)', $p['priority'], 4) . $box('watermark', 'Credit line on videos', (bool) $p['watermark'])
                . ($free ? '' : '<br>' . $price('plan', $id, ['month', 'year']) . "<details><summary>App store products</summary>$stores</details>") . '<br>' . $box('active', $free ? 'Shown on the pricing page' : 'On sale', (bool) $p['active']) . '<button>Save</button>');
        };
        $body = '<p>A paid plan appears on the pricing page once it is on sale and has a price in a currency you take. Empty price: not offered in that currency.</p>';
        foreach (['ours' => 'With our AI', 'own' => 'Bring your own AI'] as $f => $label) {
            $body .= "<h2>$label</h2>";
            foreach (Db::all("SELECT p.*, (SELECT COUNT(*) FROM subscriptions s WHERE s.plan_id = p.id AND s.status <> 'ended') n FROM plans p WHERE family = ? ORDER BY sort, id", [$f]) as $p) {
                $body .= '<details class="box"><summary>' . self::e($p['name']) . ' <span class="mute">' . ($p['active'] ? ($p['is_free'] ? 'free plan' : 'on sale') : 'not on sale') . ($p['is_free'] ? '' : ", {$p['n']} customer" . ((int) $p['n'] === 1 ? '' : 's')) . '</span></summary>' . $form($p) . '</details>';
            }
        }
        $body .= '<details class="box"><summary>New plan</summary>' . $form(['id' => 0, 'is_free' => 0, 'name' => '', 'blurb' => '', 'sort' => 5, 'videos' => 10, 'tokens' => 1000000, 'max_seconds' => 120, 'storage_mb' => 3000, 'projects' => 30, 'retention_days' => 60, 'priority' => 5, 'watermark' => 0, 'active' => 0]) . '</details><h2>Packs</h2><p>Bought once, used after the month\'s own amount, and kept until used.</p>';
        foreach ([...Db::all('SELECT * FROM packs ORDER BY id'), ['id' => 0, 'name' => '', 'tokens' => 1000000, 'videos' => 10, 'active' => 0]] as $p) {
            $body .= '<details class="box"><summary>' . self::e($p['name'] ?: 'New pack') . ' <span class="mute">' . ($p['active'] ? 'on sale' : 'not on sale') . '</span></summary>' . self::form($me, 'pack', self::hid('id', $p['id']) . $in('name', 'Name', $p['name'], 24) . $in('videos', 'Videos', $p['videos'], 5) . $in('tokens', 'Tokens', $p['tokens'], 12) . $price('pack', (int) $p['id'], ['once']) . $box('active', 'On sale', (bool) $p['active']) . '<button>Save</button>') . '</details>';
        }
        self::page($me, 'Plans', $body);
    }

    public static function coupons(array $me): void
    {
        $active = ['on' => ' AND c.active = 1', 'off' => ' AND c.active = 0'][self::get('active')] ?? '';
        [$rows, $more] = self::paged("c.*, (SELECT COUNT(*) FROM payments p WHERE p.coupon_id = c.id AND p.status = 'paid') used", "coupons c WHERE c.code LIKE ?$active", [self::like(self::get('q'))], 'c.id DESC');
        self::page($me, 'Coupons', '<p>A coupon takes a percentage off the first payment. Renewals are at the full price.</p>' . self::form($me, 'coupon', '<label class="in">Code<br><input name="code" required maxlength="30"></label><label class="in">Percent off<br><input name="percent" size="4" required></label><label class="in">Times it can be used (empty: any)<br><input name="uses" size="6"></label><label class="in">Last day (empty: none)<br><input name="expires" type="date"></label><button>Save coupon</button>') . '<h2>Your coupons</h2>' . self::search('Code', ['active' => ['On or off', ['on' => 'On', 'off' => 'Off']]])
            . self::table(['Code', '#Off', '#Used', 'Last day', ''], array_map(fn ($c) => [self::e($c['code']), "{$c['percent_off']}%", $c['used'] . ($c['max_uses'] === null ? '' : " of {$c['max_uses']}"), self::e($c['expires_at'] ?? ''), self::form($me, 'coupon', self::hid('id', $c['id']) . '<button class="plain">' . ($c['active'] ? 'Switch off' : 'Switch on') . '</button>', true)], $rows), 'No coupons match.') . $more);
    }

    public static function paymentSettings(array $me): void
    {
        $tick = fn (string $name, string $value, string $label, bool $on) => '<label class="in"><input type="checkbox" name="' . $name . '" value="' . $value . '"' . ($on ? ' checked' : '') . "> $label</label>";
        $secret = fn (string $k, string $label, bool $long = false) => "<label>$label <span class=\"" . (Settings::get("secret_$k") !== '' ? 'ok">saved' : 'mute">not set') . '</span><br>' . ($long ? "<textarea name=\"$k\" placeholder=\"Paste to replace\"></textarea>" : "<input type=\"password\" autocomplete=\"off\" name=\"$k\" size=\"50\" placeholder=\"Paste to replace\">") . '</label>';
        $line = fn (string $k, string $label) => "<label>$label<br><input name=\"$k\" size=\"50\" value=\"" . self::e(Settings::get($k)) . '"></label>';
        $body = '<h2>Currencies</h2><p>Who takes the payment for each currency.</p>';
        $names = array_map(fn ($p) => $p[1], Billing::PROVIDERS) + ['-' => 'Not taken'];
        foreach (Money::CURRENCIES as $c => [, $name]) {
            $body .= '<label class="in">' . $name . '<br>' . self::select("currency_{$c}_provider", $names, Settings::get("currency_{$c}_provider")) . '</label>';
        }
        $tests = '';
        foreach (Billing::PROVIDERS as $p => [$class, $label]) {
            $body .= "<div class=\"box\"><h2>$label</h2>" . $tick("{$p}_enabled", '1', 'Take payments with it', Settings::get("{$p}_enabled") === '1') . '<label class="in">Mode ' . self::select("{$p}_mode", ['test' => 'Test, no real money', 'live' => 'Live'], Settings::get("{$p}_mode")) . '</label>';
            foreach ($class::secrets() as $k => $l) {
                $body .= $secret("{$p}_test_$k", "$l, test") . $secret("{$p}_live_$k", "$l, live");
            }
            $on = explode(',', Settings::get("{$p}_methods"));
            $body .= '<p>Ways to pay in naira. Dollar payments use what the provider allows.</p>' . implode('', array_map(fn ($k, $l) => $tick("{$p}_methods[]", $k, $l, in_array($k, $on, true)), array_keys($class::methods()), $class::methods()))
                . "<p>Webhook address, to paste in your $label dashboard (test and live):<br><b>" . self::e(Site::url("/webhooks/$p")) . '</b><br><span class="mute">Last message received: ' . self::e(Settings::get("{$p}_last_message") ?: 'none yet') . '</span></p></div>';
            $tests .= self::form($me, 'test-payments', self::hid('provider', $p) . "<button class=\"plain\">Test the saved $label key</button>");
        }
        $body .= '<div class="box"><h2>Google Play</h2><p>Needed to sell plans inside the Android app. Leave off until your Play products exist; the app then shows no prices.</p>' . $tick('google_enabled', '1', 'Sell in the Android app', Settings::get('google_enabled') === '1') . $line('google_package', 'Package name') . $secret('google_service_account', 'Service account key (JSON)', true) . '</div>'
            . '<div class="box"><h2>App Store</h2>' . $tick('apple_enabled', '1', 'Sell in the iOS app', Settings::get('apple_enabled') === '1') . $line('apple_bundle', 'Bundle ID') . $line('apple_issuer', 'Issuer ID') . $line('apple_key_id', 'Key ID') . $secret('apple_key', 'In-app purchase key (.p8)', true) . '</div>';
        self::page($me, 'Payment settings', self::form($me, 'payment-settings', "$body<button>Save</button>") . "<br>$tests");
    }

    private static function range(): int
    {
        return in_array((int) ($_GET['days'] ?? 30), [7, 30, 90], true) ? (int) ($_GET['days'] ?? 30) : 30;
    }

    public static function tokens(array $me): void
    {
        $days = self::range();
        $since = gmdate('Y-m-d', time() - ($days - 1) * 86400);
        $day = [];
        foreach (Db::all('SELECT DATE(created_at) d, SUM(input_tokens + output_tokens) t FROM usage_events WHERE created_at >= ? GROUP BY d', [$since]) as $r) {
            $day[$r['d']] = (int) $r['t'];
        }
        $sum = Db::row("SELECT COALESCE(SUM(IF(source = 'ours', input_tokens + output_tokens, 0)), 0) ours, COALESCE(SUM(IF(source = 'own', input_tokens + output_tokens, 0)), 0) own, COALESCE(SUM(IF(source = 'ours', cost_micros, 0)), 0) c, SUM(charged = 0) free, SUM(counted = 0) unknown FROM usage_events WHERE created_at >= ?", [$since]);
        $group = fn (string $cols) => Db::all("SELECT $cols, source, COUNT(*) n, SUM(input_tokens) i, SUM(output_tokens) o, SUM(cost_micros) c, SUM(counted = 0) u FROM usage_events WHERE created_at >= ? GROUP BY $cols, source ORDER BY SUM(input_tokens + output_tokens) DESC LIMIT 30", [$since]);
        $rows = fn (string $cols, callable $name) => array_map(fn ($r) => [$name($r), $r['source'] === 'ours' ? 'Us' : 'Customer', number_format((int) $r['n']), number_format((int) $r['i']), number_format((int) $r['o']), self::usd($r['c']), (int) $r['u'] ? "<span class=\"bad\">{$r['u']}</span>" : '0'], $group($cols));
        $head = ['Paid by', '#Calls', '#Tokens in', '#Tokens out', '#Cost', '#Calls without a count'];
        [$top, $more] = self::paged('*', '(SELECT u.*, SUM(e.input_tokens + e.output_tokens) t, SUM(e.cost_micros) c FROM usage_events e JOIN users u ON u.id = e.user_id WHERE e.created_at >= ? AND u.email LIKE ? GROUP BY u.id) x', [$since, self::like(self::get('q'))], 't DESC, id', 'p', 25);
        $links = '<p>' . implode(' &nbsp; ', array_map(fn ($d) => $d === $days ? "<b>$d days</b>" : '<a href="' . Admin::url('/admin/tokens') . "?days=$d\">$d days</a>", [7, 30, 90])) . ' &nbsp; <a href="' . Admin::url('/admin/tokens.csv') . "?days=$days\">Download every call as CSV</a></p>";
        self::page($me, 'Tokens', $links . self::stats(['On our AI' => number_format((int) $sum['ours']), 'Our cost' => self::usd($sum['c']), 'On customers\' own AI' => number_format((int) $sum['own']), 'Calls not charged (failed on our side)' => (int) $sum['free'], 'Calls without a count' => (int) $sum['unknown']]) . '<br>' . self::days($day, $days, fn ($v) => number_format($v) . ' tokens')
            . '<p class="mute">Compare "Our cost" and the tokens per model with the usage page of the AI company once a month. Calls without a count failed or came back without a size; a few are normal.</p>'
            . '<h2>Customers using most</h2>' . self::search('Email', [], ['days' => $days]) . self::table(['Customer', 'Plan', 'This month against the cap', "#Tokens, $days days", '#Cost'], array_map(function ($u) {
                $l = Plan::limits($u);
                return [self::person((int) $u['id'], $u['email']), self::e($l['plan']['name']), self::meter($l['tokensUsed'], $l['tokens']), number_format((int) $u['t']), self::usd($u['c'])];
            }, $top), 'Nobody matches.') . $more
            . '<h2>By model</h2>' . self::table(['Model', ...$head], $rows('provider, model', fn ($r) => self::e("{$r['provider']} {$r['model']}")))
            . '<h2>By plan</h2>' . self::table(['Plan', ...$head], $rows('plan_code', fn ($r) => self::e($r['plan_code'] ?: 'before plans')))
            . '<h2>By step</h2>' . self::table(['Step', ...$head], $rows('action', fn ($r) => self::e($r['action']))));
    }

    public static function tokensCsv(): void
    {
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="tokens-' . gmdate('Y-m-d') . '.csv"');
        $out = fopen('php://output', 'w');
        $cols = ['when_utc', 'customer', 'plan', 'project', 'job', 'step', 'paid_by', 'provider', 'model', 'tokens_in', 'tokens_out', 'cost_usd', 'charged', 'counted'];
        fputcsv($out, $cols, ',', '"', '');
        $st = Db::run('SELECT e.*, u.email FROM usage_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.created_at >= ? ORDER BY e.id', [gmdate('Y-m-d', time() - (self::range() - 1) * 86400)]);
        // A leading = + - @ would run as a formula in a spreadsheet.
        $safe = fn (string $s) => preg_match('/^[=+\-@\t\r]/', $s) ? "'$s" : $s;
        while ($r = $st->fetch()) {
            fputcsv($out, [$r['created_at'], $safe($r['email'] ?? 'deleted'), $r['plan_code'], $safe($r['slug']), $r['job_id'], $r['action'], $r['source'], $r['provider'], $safe($r['model']), $r['input_tokens'], $r['output_tokens'], number_format($r['cost_micros'] / 1e6, 6, '.', ''), $r['charged'], $r['counted']], ',', '"', '');
        }
    }

    public static function ai(array $me): void
    {
        $now = Settings::get('ai_provider');
        $keys = '';
        foreach (Ai::PROVIDERS as $id => $p) {
            $has = Ai::ourKey($id) !== '';
            $keys .= '<label>' . self::e($p['label']) . ' key <span class="' . ($has ? 'ok">saved' : 'mute">not set') . "</span><br><input type=\"password\" autocomplete=\"off\" name=\"key_$id\" size=\"50\" placeholder=\"Paste to replace\"></label>";
        }
        $prices = array_map(fn ($r) => [self::e($r['provider']), self::e($r['model']), '$' . rtrim(rtrim($r['input_usd'], '0'), '.'), '$' . rtrim(rtrim($r['output_usd'], '0'), '.'), self::form($me, 'model-price', self::hid('provider', $r['provider']) . self::hid('model', $r['model']) . self::hid('delete', 1) . '<button class="plain">Remove</button>', true)], Db::all('SELECT * FROM model_prices ORDER BY provider, model'));
        self::page($me, 'AI', '<p>This month: ' . self::meter(Ai::used(), (int) Settings::get('global_monthly_cap')) . ' tokens</p>' . self::form($me, 'ai', '<label>Who writes for customers on our AI<br>' . self::select('ai_provider', array_map(fn ($p) => $p['label'], Ai::PROVIDERS), $now) . '</label><label>Model<br><input name="ai_model" size="40" value="' . self::e(Settings::get('ai_model')) . '"></label>'
            . '<label>Most tokens all customers together may use on our key in a month. You get an email at 80% and 100%.<br><input name="global_monthly_cap" value="' . self::e(Settings::get('global_monthly_cap')) . "\"></label>$keys<button>Save</button>") . '<br>' . self::form($me, 'test-ai', '<button class="plain">Test the saved settings</button>')
            . '<h2>Price per model</h2><p>US dollars per million tokens, from the AI company\'s price page. Used for the cost numbers in admin, not for what customers pay. The start of a model name is enough.</p>' . self::table(['Provider', 'Model', '#In', '#Out', ''], $prices, 'No prices yet, so cost shows as $0.')
            . self::form($me, 'model-price', '<label class="in">Provider<br>' . self::select('provider', array_map(fn ($p) => $p['label'], Ai::PROVIDERS), $now) . '</label><label class="in">Model<br><input name="model" required value="' . self::e(Settings::get('ai_model')) . '"></label><label class="in">In<br><input name="in" size="8" required></label><label class="in">Out<br><input name="out" size="8" required></label><button>Save price</button>'));
    }

    public static function voices(array $me): void
    {
        $settings = Voices::json('/api/settings');
        $res = Voices::json('/api/resources');
        if (!$settings || !$res) {
            self::page($me, 'Voices', '<p class="warn">The engine did not answer. Check NODE_BIN and ENGINE_DIR in .env.</p>');
            return;
        }
        $task = Voices::task();
        $busy = $task && in_array($task['state'], ['waiting', 'running'], true);
        $said = '';
        if ($task) {
            $what = self::e("{$task['action']} {$task['id']} {$task['option']}");
            $said = $busy ? "<p class=\"warn\">Working on: $what. Reload this page in a minute.</p>"
                : ($task['state'] === 'failed' ? "<p class=\"warn\">Did not finish: $what</p><pre>" . self::e($task['log']) . '</pre>' : "<p class=\"mute\">Last finished: $what</p>");
        }
        $button = fn (string $do, string $id, string $option, string $label) => $busy ? '' : self::form($me, 'voice-resource', self::hid('do', $do) . self::hid('resource', $id) . self::hid('option', $option) . "<button class=\"plain\">$label</button>", true);

        $voices = $settings['kokoro']['voices'] ?? [];
        $hidden = Voices::hidden();
        $who = ['af' => 'US female', 'am' => 'US male', 'bf' => 'UK female', 'bm' => 'UK male'];
        $name = function (string $v) use ($who) {
            if (str_starts_with($v, 'piper:')) {
                return substr($v, 6) . ' (Piper)';
            }
            [$p, $n] = array_pad(explode('_', $v, 2), 2, '');
            return $n === '' ? $v : ucfirst($n) . ', ' . ($who[$p] ?? $p);
        };
        $boxes = implode('', array_map(fn ($v) => '<label class="in">' . self::hid('all[]', $v) . '<input type="checkbox" name="on[]" value="' . self::e($v) . '"' . (in_array($v, $hidden, true) ? '' : ' checked') . '> ' . self::e($name($v)) . '</label>', $voices));
        $offered = $voices ? self::form($me, 'voices-offered', "<div class=\"box\">$boxes<br><button>Save</button></div>") : '<p class="warn">No voice is installed yet, so videos would be silent. Install the Kokoro voice model below.</p>';
        $listen = $voices ? '<h2>Listen</h2>' . str_replace('<form ', '<form target="_blank" ', self::form($me, 'voice-sample', '<label class="in">Voice<br>' . self::select('voice', array_combine($voices, array_map($name, $voices)), $voices[0]) . '</label><label class="in">Words<br><input name="text" size="60" value="Here is how your next video could sound."></label><button>Hear it</button>', true)) : '';

        $rows = [];
        foreach ($res['items'] ?? [] as $it) {
            if (!in_array($it['id'], ['kokoro-model', 'kokoro-voices', 'piper', 'audio-pack'], true)) {
                continue;
            }
            $act = match ($it['id']) {
                'kokoro-model' => $it['status'] === 'installed' ? '' : $button('install', 'kokoro', 'full', 'Install (about 330 MB)') . ' ' . $button('install', 'kokoro', 'small', 'Install the half-size one'),
                'kokoro-voices' => implode(' ', array_map(fn ($p) => !empty($p['base']) ? '' : $button($p['installed'] ? 'remove' : 'install', 'kokoro-voices', $p['id'], ($p['installed'] ? 'Remove ' : 'Add ') . self::e($p['label'])), $it['packs'] ?? [])),
                default => $it['status'] === 'installed' ? $button('remove', $it['id'], '', 'Remove') : $button('install', $it['id'], '', 'Install'),
            };
            $rows[] = [self::e($it['title']) . '<br><span class="mute">' . self::e($it['description']) . '</span>', $it['status'] === 'installed' ? '<span class="ok">installed</span>' : '<span class="mute">not installed</span>', $act];
        }

        $q = self::get('q');
        $found = '';
        if ($q !== '') {
            $list = Voices::json('/api/resources/piper-voices?q=' . rawurlencode($q))['voices'] ?? [];
            $found = self::table(['Voice', 'Language', 'Quality', '#MB', ''], array_map(fn ($v) => [self::e($v['key']), self::e($v['language']), self::e($v['quality']), (int) $v['sizeMB'],
                $button($v['installed'] ? 'remove' : 'install', 'piper-voices', $v['key'], $v['installed'] ? 'Remove' : 'Install')], array_slice($list, 0, 40)), 'Nothing found, or the voice list could not be loaded.');
        }
        $remote = Env::get('RENDER_MODE', 'local') !== 'local' ? '<p class="warn">Videos are made on another machine (RENDER_MODE). It needs the same voices installed.</p>' : '';
        self::page($me, 'Voices', $said . $remote . '<p>Customers choose among the voices ticked here, and can hear each one on their own words. A video already made keeps its voice.</p>' . $offered . $listen
            . '<h2>Installed on this server</h2>' . self::table(['', 'State', ''], $rows) . '<p class="mute">Disk used by voices and tools: ' . (int) ($res['dataSizeMB'] ?? 0) . ' MB' . (isset($res['freeGB']) ? ', ' . (float) $res['freeGB'] . ' GB free' : '') . '.</p>'
            . '<h2>Add a Piper voice</h2><p>Each Piper voice has its own licence. Read its model card on huggingface.co/rhasspy/piper-voices before offering it for videos people earn from. It needs the Piper engine above.</p>' . self::search('Language or name, for example english') . $found);
    }

    public static function styles(array $me): void
    {
        $catalog = Styles::catalog();
        $all = $catalog['artStyles'] ?? [];
        if (!$all) {
            self::page($me, 'Styles', '<p class="warn">The style list could not be loaded from the engine. Check NODE_BIN and ENGINE_DIR in .env.</p>');
            return;
        }
        $catLabels = [];
        foreach ($catalog['styleCategories'] ?? [] as $c) {
            if (isset($c['id'], $c['label'])) {
                $catLabels[(string) $c['id']] = (string) $c['label'];
            }
        }
        $hidden = array_flip(Styles::hidden());
        $home = array_flip(Site::homeStyleIds());
        $noImages = in_array(Env::get('ENGINE_IMAGE', 'placeholder'), ['placeholder', 'none', ''], true);

        $q = strtolower(trim(self::get('q')));
        $cat = self::get('cat');
        $engine = self::get('engine');

        $filtered = [];
        $appCount = 0;
        $homeCount = 0;
        foreach ($all as $s) {
            $id = (string) ($s['id'] ?? '');
            if ($id === '') {
                continue;
            }
            $inApp = !isset($hidden[$id]);
            $onHome = isset($home[$id]);
            if ($inApp) {
                $appCount++;
            }
            if ($onHome) {
                $homeCount++;
            }
            $eng = Styles::engineLabel($s);
            $catId = (string) ($s['catalog']['category'] ?? '');
            if ($cat !== '' && $catId !== $cat) {
                continue;
            }
            if ($engine !== '' && strtolower($eng) !== strtolower($engine)) {
                continue;
            }
            if ($q !== '') {
                $hay = strtolower($id . ' ' . ($s['label'] ?? '') . ' ' . ($s['blurb'] ?? '') . ' ' . $eng . ' ' . implode(' ', (array) ($s['catalog']['tags'] ?? [])));
                if (!str_contains($hay, $q)) {
                    continue;
                }
            }
            $filtered[] = $s;
        }

        $cards = '';
        $hex = fn (mixed $v, string $fb) => is_string($v) && preg_match('/^#[0-9a-fA-F]{6}$/', $v) ? $v : $fb;
        foreach ($filtered as $s) {
            $id = (string) $s['id'];
            $label = (string) ($s['label'] ?? $id);
            $blurb = (string) ($s['blurb'] ?? '');
            $eng = Styles::engineLabel($s);
            $catId = (string) ($s['catalog']['category'] ?? '');
            $catName = $catLabels[$catId] ?? $catId;
            $inApp = !isset($hidden[$id]);
            $onHome = isset($home[$id]);
            $hasStaticPoster = Styles::staticClipPath($id, 'poster') !== null;
            $hasStaticPreview = Styles::staticClipPath($id, 'preview') !== null;
            $hasPoster = $hasStaticPoster || !empty($s['hasPoster']);
            $hasPreview = $hasStaticPreview || !empty($s['hasPreview']);
            $canHome = $hasPoster || $hasPreview;
            $posterUrl = $hasStaticPoster ? rtrim((string) parse_url(Env::get('APP_URL'), PHP_URL_PATH), '/') . "/site/clips/$id.webp" : Admin::url("/admin/styles/$id/poster");
            $previewUrl = $hasStaticPreview ? rtrim((string) parse_url(Env::get('APP_URL'), PHP_URL_PATH), '/') . "/site/clips/$id.mp4" : Admin::url("/admin/styles/$id/preview");

            if ($hasPreview) {
                $media = '<video controls muted loop playsinline preload="none"' . ($hasPoster ? ' poster="' . self::e($posterUrl) . '"' : '') . ' src="' . self::e($previewUrl) . '" aria-label="' . self::e($label) . ' preview"></video>';
            } elseif ($hasPoster) {
                $media = '<img src="' . self::e($posterUrl) . '" alt="' . self::e($label) . '" loading="lazy">';
            } else {
                $theme = (array) ($s['theme'] ?? []);
                $g = $hex($theme['ground'] ?? null, '#0a1626');
                $ink = $hex($theme['ink'] ?? null, '#f1f5f9');
                $a1 = $hex($theme['accent'] ?? null, '#38bdf8');
                $a2 = $hex($theme['accent2'] ?? null, '#ffd166');
                $media = '<div class="sswatch" style="background:' . $g . ';color:' . $ink . '"><div class="sdots"><i style="background:' . $a1 . '"></i><i style="background:' . $a2 . '"></i><i style="background:' . $ink . '"></i></div><span style="font-size:12px;opacity:.85">' . self::e($eng) . '</span></div>';
            }

            $badgeCls = $eng === 'Film' ? ' film' : ($eng === 'Pictures' ? ' pic' : '');
            $picNote = $eng === 'Pictures' && $noImages ? '<div class="mute" style="font-size:12px">Needs an image AI connected to appear in the app.</div>' : '';
            $homeNote = !$canHome ? ' title="No sample clip or poster yet"' : '';
            $homeLbl = $canHome ? 'Show on home' : 'Show on home (no clip)';
            $homeBox = $canHome || $onHome
                ? '<label><input type="checkbox" name="home[]" value="' . self::e($id) . '"' . ($onHome ? ' checked' : '') . '> ' . self::e($homeLbl) . '</label>'
                : '<label class="dis"' . $homeNote . '><input type="checkbox" disabled> ' . self::e($homeLbl) . '</label>';

            $cards .= '<div class="scard' . (!$inApp && !$onHome ? ' off' : '') . '">'
                . '<div class="sprev">' . $media . '</div>'
                . '<div class="sbody">'
                . self::hid('all[]', $id)
                . '<div class="smeta"><span class="sbadge' . $badgeCls . '">' . self::e($eng) . '</span><span class="mute">' . self::e($catName) . '</span></div>'
                . '<div class="stitle">' . self::e($label) . '</div>'
                . '<div class="sblurb">' . self::e($blurb) . '</div>'
                . $picNote
                . '<div class="mute" style="font-size:11px">' . self::e($id) . '</div>'
                . '<div class="schecks">'
                . '<label><input type="checkbox" name="app[]" value="' . self::e($id) . '"' . ($inApp ? ' checked' : '') . '> Show in app</label>'
                . $homeBox
                . '</div></div></div>';
        }

        $filterBar = self::search('Name, tag or id', [
            'cat' => ['All categories', $catLabels],
            'engine' => ['All types', ['film' => 'Film', 'sharkframes' => 'SharkFrames', 'pictures' => 'Pictures']],
        ]);
        $keep = self::hid('keep_q', self::get('q')) . self::hid('keep_cat', $cat) . self::hid('keep_engine', $engine);
        $actions = '<div class="sbar"><button>Save changes</button><button class="plain" name="reset_home" value="1">Reset home to default 12</button>'
            . '<span class="mute">Showing ' . count($filtered) . ' of ' . count($all) . ' · ' . $appCount . ' in app · ' . $homeCount . ' on home</span></div>';
        $grid = $cards !== '' ? '<div class="sgrid">' . $cards . '</div>' : '<p class="mute">No styles match that filter.</p>';

        self::page($me, 'Styles',
            '<p>Preview each look and choose where it appears. <b>Show in app</b> controls what customers can pick when creating a video. <b>Show on home</b> controls the sample clips on the home page and Examples page. Existing videos always keep their style.</p>'
            . $filterBar
            . self::form($me, 'styles-offered', $keep . $actions . $grid . ($filtered ? $actions : '')));
    }

    /** $draft: what was typed but not saved, to look at first. */
    public static function content(array $me, array $draft = []): void
    {
        $f = '<p class="mute">To preview and pick styles visually for both the home page and the app, open <a href="' . Admin::url('/admin/styles') . '">Styles</a>.</p>';
        foreach (self::CONTENT as $k => $c) {
            $v = $draft[$k] ?? Settings::get($k);
            $f .= "<label>{$c[0]}<br>" . match ($c[1]) {
                'choice' => self::select($k, $c[2], $v),
                'line' => "<input name=\"$k\" size=\"70\" value=\"" . self::e($v) . '">',
                'text' => "<textarea name=\"$k\">" . self::e($v) . '</textarea>',
                'long' => "<textarea class=\"long\" name=\"$k\">" . self::e($v) . '</textarea>',
            } . '</label>';
        }
        $look = '';
        if ($draft) {
            $news = trim($draft['announcement'] ?? '');
            $look = '<div class="box"><h2>How the announcement will look</h2>' . ($news === '' ? '<p class="mute">Empty, so nothing is shown.</p>' : '<div class="news">' . self::e($news) . '</div>') . '<p class="mute">Nothing is saved yet.</p></div>';
        }
        self::page($me, 'Content', $look . self::form($me, 'content', "$f<button>Save</button> <button class=\"plain\" name=\"preview\" value=\"1\">Preview the announcement</button>"));
    }

    /** Made-up values, so a preview reads like the real email. */
    private static function sample(string $text): string
    {
        return strtr($text, ['{name}' => 'Ada', '{email}' => 'ada@example.com', '{link}' => rtrim(Env::get('APP_URL'), '/') . '/app/', '{plan}' => 'Creator', '{date}' => Plan::day(gmdate('Y-m-d H:i:s', time() + 30 * 86400)),
            '{amount}' => '$10.00', '{item}' => 'Creator, monthly', '{video}' => 'Why cats land on their feet', '{why}' => 'The voice could not be made. Try again.', '{ai}' => 'our AI', '{question}' => 'Where is my video?', '{reply}' => 'It is ready under My videos.']);
    }

    public static function emails(array $me, ?array $draft = null): void
    {
        $body = '<p>Words in {braces} are filled in when the email is sent. Keep them.</p>';
        foreach (Mailer::TEMPLATES as $id => [$when]) {
            $changed = Settings::get("mail_{$id}_subject") !== '' || Settings::get("mail_{$id}_text") !== '';
            $mine = ($draft['id'] ?? '') === $id;
            $subject = $mine ? $draft['subject'] : Mailer::subject($id);
            $text = $mine ? $draft['text'] : Mailer::text($id);
            $look = '<p class="mute">' . ($mine ? 'Preview of what you typed. Nothing is saved yet.' : 'What the customer gets, with made-up details:') . '</p><div class="box"><p><b>' . self::e(self::sample($subject)) . '</b></p><p>' . nl2br(self::e(self::sample($text))) . '</p></div>';
            $body .= '<details class="box"' . ($mine ? ' open' : '') . '><summary>' . self::e($when) . ($changed ? ' <span class="mute">changed</span>' : '') . '</summary>' . self::form($me, 'email', self::hid('template', $id) . '<label>Subject<br><input name="subject" size="70" value="' . self::e($subject) . '"></label><label>Text<br><textarea class="long" name="text">' . self::e($text) . '</textarea></label><button>Save</button> <button class="plain" name="preview" value="1">Preview</button> <button class="plain" name="reset" value="1">Back to the original</button>') . $look . '</details>';
        }
        self::page($me, 'Emails', $body);
    }

    public static function staff(array $me): void
    {
        $roles = ['support' => 'Support: customers, approvals, messages and jobs', 'admin' => 'Administrator: everything', 'user' => 'Customer: no admin access'];
        $role = in_array(self::get('role'), ['admin', 'support'], true) ? self::get('role') : '';
        [$rows, $more] = self::paged('*', "users WHERE role <> 'user' AND email LIKE ?" . ($role ? ' AND role = ?' : ''), [self::like(self::get('q')), ...($role ? [$role] : [])], 'role DESC, id');
        self::page($me, 'Staff', self::search('Email', ['role' => ['Any role', ['admin' => 'Administrator', 'support' => 'Support']]]) . self::table(['Email', 'Role', 'Two-step sign-in', 'Last seen'], array_map(fn ($u) => [self::e($u['email']), $u['role'] === 'admin' ? 'Administrator' : 'Support', $u['totp_secret'] ? '<span class="ok">On</span>' : '<span class="bad">Off</span>', self::e($u['last_seen_at'] ?? 'never')], $rows), 'Nobody matches.') . $more
            . '<h2>Add or change someone</h2><p>They sign up in the app first.</p>' . self::form($me, 'staff', '<label class="in">Email<br><input name="email" type="email" required></label><label class="in">Role<br>' . self::select('role', $roles, 'support') . '</label><button>Save</button>'));
    }

    public static function security(array $me): void
    {
        $out = '<h2>Sign out</h2>' . self::form($me, 'logout', '<button class="plain">Sign out</button>');
        if (Db::value('SELECT totp_secret FROM users WHERE id = ?', [$me['id']])) {
            self::page($me, 'My sign-in', '<p class="ok">Two-step sign-in is on. You need a code from your authenticator app each time you open the admin area.</p><h2>Turn it off</h2>' . self::form($me, 'totp-off', '<label>Your password<br><input type="password" name="password" required autocomplete="current-password"></label><button class="risk">Turn off</button>') . $out);
            return;
        }
        $s = Totp::secret();
        self::page($me, 'My sign-in', '<p>With two-step sign-in, a stolen password is not enough to open the admin area.</p><ol><li>Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password).</li><li>Add an account by hand. Name: Studio admin. Key:<br><b>' . chunk_split($s, 4, ' ') . '</b></li><li>Enter the 6-digit code it shows.</li></ol>'
            . self::form($me, 'totp-on', self::hid('secret', Crypto::seal($s)) . '<label>Code<br><input name="code" inputmode="numeric" autocomplete="one-time-code" required></label><button>Turn on</button>') . '<p class="mute">Lost your phone later? Someone with server access can run: php saas/bin/make-admin.php your@email --reset-code</p>' . $out);
    }

    public static function log(array $me): void
    {
        $like = self::like(self::get('q'));
        $whos = array_column(Db::all('SELECT DISTINCT who FROM audit ORDER BY who LIMIT 100'), 'who');
        $who = in_array(self::get('who'), $whos, true) ? self::get('who') : '';
        [$rows, $more] = self::paged('*', 'audit WHERE (action LIKE ? OR target LIKE ? OR detail LIKE ?)' . ($who ? ' AND who = ?' : ''), [$like, $like, $like, ...($who ? [$who] : [])], 'id DESC', 'p', 100);
        self::page($me, 'Activity log', '<p>Every change made in the admin area.</p>' . self::search('What, on whom, or details', $whos ? ['who' => ['Anyone', array_combine($whos, $whos)]] : [])
            . self::table(['When', 'Who', 'What', 'On', 'Details', 'From'], array_map(fn ($a) => array_map(self::e(...), [$a['created_at'], $a['who'], $a['action'], $a['target'], $a['detail'], $a['ip']]), $rows), 'Nothing matches.') . $more);
    }
}
