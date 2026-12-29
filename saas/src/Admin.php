<?php
namespace App;

/** The admin area: signing in, who may open what, and every change it can make. The pages are in AdminPages. */
final class Admin
{
    private const COOKIE = 'ssadmin';

    /** Page => [name in the menu, open to support staff too] */
    public const MENU = [
        '/admin' => ['Today', true], '/admin/approvals' => ['Approvals', true], '/admin/customers' => ['Customers', true], '/admin/support' => ['Support', true], '/admin/jobs' => ['Jobs', true],
        '/admin/payments' => ['Payments', false], '/admin/plans' => ['Plans', false], '/admin/coupons' => ['Coupons', false], '/admin/tokens' => ['Tokens', false],
        '/admin/payment-settings' => ['Payment settings', false], '/admin/ai' => ['AI', false], '/admin/voices' => ['Voices', false], '/admin/styles' => ['Styles', false], '/admin/content' => ['Content', false], '/admin/emails' => ['Emails', false],
        '/admin/staff' => ['Staff', false], '/admin/security' => ['My sign-in', true], '/admin/log' => ['Activity log', false],
    ];

    /** How the menu is grouped. Every page in MENU is in exactly one group. */
    public const GROUPS = [
        'Today' => ['/admin'],
        'Customers' => ['/admin/customers', '/admin/approvals', '/admin/support', '/admin/jobs'],
        'Money' => ['/admin/payments', '/admin/plans', '/admin/coupons', '/admin/payment-settings'],
        'AI' => ['/admin/ai', '/admin/voices', '/admin/tokens'],
        'Site' => ['/admin/styles', '/admin/content', '/admin/emails'],
        'Team' => ['/admin/staff', '/admin/security', '/admin/log'],
    ];

    /** Changes support staff may make; everything else is for administrators. */
    private const SUPPORT_MAY = ['logout', 'approve', 'decline', 'note', 'cancel-job', 'retry-job', 'retry-group', 'reply', 'resolve', 'totp-on', 'totp-off'];

    public static function url(string $p): string
    {
        return rtrim((string) parse_url(Env::get('APP_URL'), PHP_URL_PATH), '/') . $p;
    }

    private static function cookie(string $value, int $expires): void
    {
        setcookie(self::COOKIE, $value, ['expires' => $expires, 'path' => self::url('/admin'), 'httponly' => true, 'samesite' => 'Strict', 'secure' => str_starts_with(Env::get('APP_URL'), 'https://')]);
    }

    public static function handle(string $method, string $path): void
    {
        header('Cache-Control: no-store');
        if ($path === '/admin/login' && $method === 'POST') {
            self::login();
            return;
        }
        $token = $_COOKIE[self::COOKIE] ?? '';
        $me = is_string($token) && $token !== '' ? Auth::fromToken($token) : null;
        // An app session is not enough: only signing in here (with the code, when it is on) opens the admin area.
        if (!$me || !$me['is_admin'] || !in_array($me['role'], ['admin', 'support'], true)) {
            Http::page('Admin sign in', '<form method="post" action="' . self::url('/admin/login') . '"><label for="e">Email</label><input id="e" name="email" type="email" required autocomplete="username"><label for="p">Password</label><input id="p" name="password" type="password" required autocomplete="current-password"><label for="c">6-digit code, if you turned on two-step sign-in</label><input id="c" name="code" inputmode="numeric" autocomplete="one-time-code"><button>Sign in</button></form>', $path === '/admin' ? 200 : 401);
            return;
        }
        $boss = $me['role'] === 'admin';
        if ($method === 'POST') {
            if (!hash_equals($me['csrf'], (string) ($_POST['csrf'] ?? ''))) {
                throw new HttpError(403, 'This page expired. Go back and reload.');
            }
            $action = substr($path, strlen('/admin/'));
            if (!$boss && !in_array($action, self::SUPPORT_MAY, true)) {
                throw new HttpError(403, 'Only administrators can do that.');
            }
            self::act($me, $action);
            return;
        }
        if (preg_match('#^/admin/(customers|jobs)/(\d+)$#', $path, $m)) {
            $m[1] === 'jobs' ? AdminPages::job($me, (int) $m[2]) : AdminPages::customer($me, (int) $m[2]);
            return;
        }
        if (preg_match('#^/admin/styles/([a-z0-9][a-z0-9-]{0,80})/(poster|preview)$#', $path, $m) && $boss) {
            Styles::media($m[1], $m[2]);
            return;
        }
        if ($path === '/admin/tokens.csv' && $boss) {
            AdminPages::tokensCsv();
            return;
        }
        $menu = self::MENU[$path] ?? throw new HttpError(404, 'No such page');
        if (!$boss && !$menu[1]) {
            throw new HttpError(403, 'Only administrators can open that page.');
        }
        $page = $path === '/admin' ? 'overview' : lcfirst(str_replace('-', '', ucwords(substr($path, 7), '-')));
        AdminPages::$page($me);
    }

    private static function login(): void
    {
        $u = Auth::checkLogin($_POST);
        if (!in_array($u['role'], ['admin', 'support'], true)) {
            throw new HttpError(403, 'This account cannot open the admin area.');
        }
        if ($u['totp_secret']) {
            Http::rateLimit("totp:{$u['id']}", 8, 900);
            $step = Totp::check((string) Crypto::open($u['totp_secret']), Http::str($_POST, 'code', 12), (int) $u['totp_last']);
            if ($step === null || Db::run('UPDATE users SET totp_last = ? WHERE id = ? AND totp_last < ?', [$step, $u['id'], $step])->rowCount() !== 1) {
                throw new HttpError(403, 'That code is wrong or was already used. Wait for the next one and try again.');
            }
        }
        $s = Auth::startSession($u, true);
        self::log($u, 'Signed in');
        self::cookie($s['token'], time() + 43200);
        self::go('/admin');
    }

    public static function log(array $me, string $action, string $target = '', string $detail = ''): void
    {
        Db::run('INSERT INTO audit (who, action, target, detail, ip) VALUES (?, ?, ?, ?, ?)', [$me['email'], $action, mb_substr($target, 0, 190), mb_substr($detail, 0, 500), Http::ip()]);
    }

    private static function go(string $to, string $said = ''): void
    {
        header('Location: ' . self::url($to) . ($said === '' ? '' : (str_contains($to, '?') ? '&' : '?') . 'said=' . rawurlencode($said)), true, 303);
    }

    private static function num(string $k, ?int $empty = 0): ?int
    {
        $v = str_replace([',', ' '], '', trim((string) ($_POST[$k] ?? '')));
        return $v === '' ? $empty : max(0, (int) $v);
    }

    private static function act(array $me, string $action): void
    {
        $id = (int) ($_POST['id'] ?? 0);
        $post = fn (string $k, int $max = 190) => Http::str($_POST, $k, $max);
        $user = fn () => Db::row('SELECT * FROM users WHERE id = ?', [$id]) ?? throw new HttpError(404, 'No such customer');
        switch ($action) {
            case 'logout':
                Auth::logout($me);
                self::cookie('', 1);
                self::go('/admin');
                return;

            case 'approve':
            case 'decline':
                $ids = array_map('intval', is_array($_POST['ids'] ?? null) ? $_POST['ids'] : [$id]);
                $to = $action === 'approve' ? 'approved' : 'declined';
                $n = 0;
                foreach ($ids as $one) {
                    $u = Db::row('SELECT * FROM users WHERE id = ? AND approval <> ? AND verified_at IS NOT NULL', [$one, $to]);
                    if ($u) {
                        Db::run('UPDATE users SET approval = ? WHERE id = ?', [$to, $one]);
                        Mailer::template($u['email'], $to, ['name' => $u['name']]);
                        self::log($me, ucfirst($to), $u['email']);
                        $n++;
                    }
                }
                self::go('/admin/approvals', "$n $to. They have been emailed.");
                return;

            case 'suspend':
                $u = $user();
                if ($id === (int) $me['id']) {
                    throw new HttpError(409, 'You cannot suspend yourself.');
                }
                $on = empty($_POST['on']) ? 0 : 1;
                Db::run('UPDATE users SET suspended = ? WHERE id = ?', [$on, $id]);
                if ($on) {
                    Db::run('DELETE FROM sessions WHERE user_id = ?', [$id]);
                    Db::run("UPDATE jobs SET cancel = 1 WHERE user_id = ? AND state = 'running'", [$id]);
                    Db::run("UPDATE jobs SET state = 'error', error = 'Account suspended' WHERE user_id = ? AND state = 'queued'", [$id]);
                }
                self::log($me, $on ? 'Suspended' : 'Restored', $u['email']);
                self::go("/admin/customers/$id", $on ? 'Suspended and signed out everywhere.' : 'Restored.');
                return;

            case 'allowance':
                $u = $user();
                $v = self::num('allowance', null);
                Db::run('UPDATE users SET token_allowance = ? WHERE id = ?', [$v, $id]);
                self::log($me, 'Changed token cap', $u['email'], $v === null ? 'back to the plan' : number_format($v));
                self::go("/admin/customers/$id", 'Saved.');
                return;

            case 'credits':
                $u = $user();
                $t = (int) str_replace([',', ' '], '', $post('tokens', 20));
                $v = (int) $post('videos', 9);
                $why = $post('reason') ?: throw new HttpError(422, 'Say why, so the record makes sense later.');
                Plan::addCredits($id, $t, $v, "$why ({$me['email']})");
                self::log($me, 'Added credits', $u['email'], number_format($t) . " tokens, $v videos: $why");
                self::go("/admin/customers/$id", 'Added.');
                return;

            case 'gift':
                $u = $user();
                $plan = Db::row('SELECT * FROM plans WHERE id = ? AND is_free = 0', [(int) $post('plan')]) ?? throw new HttpError(422, 'Choose a plan.');
                $months = min(24, max(1, (int) $post('months')));
                $s = Plan::subscription($id);
                if ($s && $s['provider'] !== 'gift') {
                    throw new HttpError(409, 'This customer pays for a plan. Cancel or refund that first.');
                }
                Db::run("UPDATE subscriptions SET status = 'ended' WHERE user_id = ? AND status <> 'ended'", [$id]);
                Db::run("INSERT INTO subscriptions (user_id, plan_id, status, provider, period, currency, amount, period_start, period_end, cancel_at_end) VALUES (?, ?, 'active', 'gift', 'month', 'USD', 0, UTC_TIMESTAMP(), ?, 1)", [$id, $plan['id'], gmdate('Y-m-d H:i:s', Plan::addMonths(time(), $months))]);
                Billing::syncAi($id, "plan given by {$me['email']}");
                self::log($me, 'Gave a plan', $u['email'], "{$plan['code']}, $months months");
                self::go("/admin/customers/$id", "{$plan['name']} is on for $months months.");
                return;

            case 'cancel-plan':
                $u = $user();
                Billing::cancel($u);
                self::log($me, 'Cancelled plan', $u['email']);
                self::go("/admin/customers/$id", 'It will not renew. The customer was emailed.');
                return;

            case 'note':
                $u = $user();
                if ($post('body', 2000) !== '') {
                    Db::run('INSERT INTO notes (user_id, author, body) VALUES (?, ?, ?)', [$id, $me['email'], $post('body', 2000)]);
                }
                self::go("/admin/customers/$id");
                return;

            case 'cancel-job':
                $j = Db::row('SELECT * FROM jobs WHERE id = ?', [$id]) ?? throw new HttpError(404, 'No such job');
                Db::run("UPDATE jobs SET state = 'error', error = 'Cancelled by support', ended_at = UTC_TIMESTAMP() WHERE id = ? AND state = 'queued'", [$id]);
                Db::run("UPDATE jobs SET cancel = 1 WHERE id = ? AND state = 'running'", [$id]);
                Plan::release($j['hold_id'] === null ? null : (int) $j['hold_id']);
                self::log($me, 'Cancelled job', "#$id");
                self::go("/admin/jobs/$id", 'Cancelled.');
                return;

            case 'retry-job':
                $j = Db::row("SELECT * FROM jobs WHERE id = ? AND state IN ('done', 'error')", [$id]) ?? throw new HttpError(409, 'This job is still going.');
                $u = Db::row('SELECT * FROM users WHERE id = ?', [$j['user_id']]);
                $new = Jobs::enqueue($u, $j['slug'], $j['stage'], array_diff_key(json_decode($j['payload'], true) ?: [], ['_source' => 1, '_video' => 1]));
                self::log($me, 'Started job again', "#$id", "as #{$new['id']}");
                self::go("/admin/jobs/{$new['id']}", 'Started again. This is the new job.');
                return;

            case 'retry-group':
                $started = $skipped = 0;
                foreach (AdminPages::failed($post('stage', 32), Http::str($_POST, 'error', 500)) as $j) {
                    $u = Db::row('SELECT * FROM users WHERE id = ?', [$j['user_id']]);
                    try {
                        Jobs::enqueue($u, $j['slug'], $j['stage'], array_diff_key(json_decode($j['payload'], true) ?: [], ['_source' => 1, '_video' => 1]));
                        $started++;
                    } catch (HttpError) {
                        $skipped++; // already making something, or out of their plan
                    }
                }
                self::log($me, 'Started a group again', $post('stage', 32), "$started started, $skipped skipped");
                self::go('/admin/jobs', "$started started again." . ($skipped ? " $skipped could not start: that customer is busy or out of videos." : ''));
                return;

            case 'reply':
                $r = Db::row('SELECT r.*, u.name FROM reports r LEFT JOIN users u ON u.id = r.user_id WHERE r.id = ?', [$id]) ?? throw new HttpError(404, 'No such message');
                $text = $post('reply', 5000) ?: throw new HttpError(422, 'Write an answer first.');
                Mailer::template((string) $r['email'], 'support_reply', ['name' => $r['name'] ?? 'there', 'reply' => $text, 'question' => $r['body']]);
                Db::run('UPDATE reports SET reply = ?, resolved = 1, replied_at = UTC_TIMESTAMP(), seen = 0 WHERE id = ?', [$text, $id]);
                self::log($me, 'Answered support', (string) $r['email']);
                self::go('/admin/support', 'Sent.');
                return;

            case 'resolve':
                Db::run('UPDATE reports SET resolved = 1 WHERE id = ?', [$id]);
                self::go('/admin/support');
                return;

            case 'refund':
                $p = Db::row('SELECT * FROM payments WHERE id = ?', [$id]) ?? throw new HttpError(404, 'No such payment');
                Billing::refund($id);
                self::log($me, 'Refunded', $p['email'], Money::show((int) $p['amount'], $p['currency']) . " {$p['reference']}");
                self::go('/admin/payments', 'The refund is on its way.');
                return;

            case 'check-payment':
                $p = Billing::settle((string) Db::value('SELECT reference FROM payments WHERE id = ?', [$id]));
                self::go('/admin/payments', 'The provider says: ' . ($p['status'] ?? 'unknown') . '.');
                return;

            case 'plan':
                self::savePlan($me, $id);
                return;

            case 'pack':
                $row = [$post('name', 60) ?: 'Pack', self::num('tokens'), self::num('videos'), empty($_POST['active']) ? 0 : 1];
                if ($id) {
                    Db::run('UPDATE packs SET name = ?, tokens = ?, videos = ?, active = ? WHERE id = ?', [...$row, $id]);
                } else {
                    Db::run('INSERT INTO packs (name, tokens, videos, active) VALUES (?, ?, ?, ?)', $row);
                    $id = (int) Db::pdo()->lastInsertId();
                }
                self::savePrices('pack', $id, ['once']);
                self::log($me, 'Saved pack', $row[0]);
                self::go('/admin/plans', 'Saved.');
                return;

            case 'coupon':
                if ($id) {
                    Db::run('UPDATE coupons SET active = 1 - active WHERE id = ?', [$id]);
                    self::log($me, 'Switched coupon on or off', "#$id");
                    self::go('/admin/coupons');
                    return;
                }
                $code = strtoupper(preg_replace('/[^A-Za-z0-9-]/', '', $post('code', 30)));
                $off = self::num('percent');
                if ($code === '' || $off < 1 || $off > 100) {
                    throw new HttpError(422, 'Give the coupon a code and a discount from 1 to 100 percent.');
                }
                $until = strtotime($post('expires') . ' 23:59:59 UTC');
                Db::run('INSERT INTO coupons (code, percent_off, max_uses, expires_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE percent_off = VALUES(percent_off), max_uses = VALUES(max_uses), expires_at = VALUES(expires_at), active = 1', [$code, $off, self::num('uses', null), $post('expires') !== '' && $until ? gmdate('Y-m-d H:i:s', $until) : null]);
                self::log($me, 'Saved coupon', $code, "$off%");
                self::go('/admin/coupons', 'Saved.');
                return;

            case 'payment-settings':
                self::savePayments($me);
                return;

            case 'test-payments':
                $p = $post('provider', 16);
                self::go('/admin/payment-settings', Billing::provider($p, Billing::isLive($p))->test());
                return;

            case 'ai':
                $p = $post('ai_provider', 16);
                if (!isset(Ai::PROVIDERS[$p])) {
                    throw new HttpError(422, 'Choose a provider.');
                }
                Settings::set('ai_provider', $p);
                Settings::set('ai_model', $post('ai_model', 80));
                Settings::set('global_monthly_cap', (string) self::num('global_monthly_cap'));
                foreach (array_keys(Ai::PROVIDERS) as $x) {
                    if ($post("key_$x", 400) !== '') {
                        Settings::setSecret("ai_$x", $post("key_$x", 400));
                    }
                }
                self::log($me, 'Saved AI settings', $p, $post('ai_model', 80));
                self::go('/admin/ai', 'Saved.');
                return;

            case 'test-ai':
                $p = Settings::get('ai_provider');
                $key = Ai::ourKey($p);
                if ($key === '' && !Ai::testMode()) {
                    throw new HttpError(422, 'There is no key for this provider yet.');
                }
                Ai::testKey($p, $key, Settings::get('ai_model') ?: Ai::PROVIDERS[$p]['model']);
                self::go('/admin/ai', 'It answered. Our AI works.');
                return;

            case 'voices-offered':
                $all = array_filter((array) ($_POST['all'] ?? []), 'is_string');
                $on = array_filter((array) ($_POST['on'] ?? []), 'is_string');
                $off = array_values(array_filter(array_diff($all, $on), fn ($v) => preg_match('/^[\w.+:-]{1,100}$/', $v) === 1));
                if ($all && count($off) === count($all)) {
                    throw new HttpError(422, 'Leave at least one voice offered.');
                }
                Settings::set('hidden_voices', implode(',', $off));
                self::log($me, 'Changed which voices are offered', count($off) . ' hidden');
                self::go('/admin/voices', 'Saved.');
                return;

            case 'voice-resource':
                Voices::queue($post('do', 10), $post('resource', 20), $post('option', 80));
                self::log($me, ucfirst($post('do', 10)) . ' voice download', $post('resource', 20), $post('option', 80));
                self::go('/admin/voices', 'Queued. It starts within a minute.');
                return;

            case 'voice-sample':
                self::voiceSample($post('voice', 100), $post('text', 300));
                return;

            case 'styles-offered':
                if (!empty($_POST['reset_home'])) {
                    Settings::set('home_looks', '');
                    Settings::set('home_looks_meta', '');
                    self::log($me, 'Reset home styles to default 12');
                    self::go('/admin/styles', 'Home page reset to the 12 default styles.');
                    return;
                }
                $validId = fn ($v) => is_string($v) && preg_match(Styles::SLUG, $v) === 1;
                $visible = array_values(array_unique(array_filter((array) ($_POST['all'] ?? []), $validId)));
                $appOn = array_values(array_unique(array_filter((array) ($_POST['app'] ?? []), $validId)));
                $homeOn = array_values(array_unique(array_filter((array) ($_POST['home'] ?? []), $validId)));

                $cat = Styles::catalog();
                $allStyles = $cat['artStyles'] ?? [];
                $byId = [];
                foreach ($allStyles as $s) {
                    if (is_string($s['id'] ?? null)) {
                        $byId[$s['id']] = $s;
                    }
                }
                $allIds = $byId ? array_keys($byId) : $visible;

                // Merge against existing hidden_looks so filtering never overwrites other categories.
                $hidden = array_flip(Styles::hidden());
                foreach ($visible as $sid) {
                    if (in_array($sid, $appOn, true)) {
                        unset($hidden[$sid]);
                    } else {
                        $hidden[$sid] = true;
                    }
                }
                $hiddenList = array_values(array_filter(array_keys($hidden), $validId));
                if ($allIds && count(array_intersect($allIds, $hiddenList)) >= count($allIds)) {
                    throw new HttpError(422, 'Leave at least one style turned on for the app.');
                }

                // Merge against current home selection (or the 12 defaults when unset).
                $currentHome = array_flip(Site::homeStyleIds());
                foreach ($visible as $sid) {
                    if (in_array($sid, $homeOn, true)) {
                        $currentHome[$sid] = true;
                    } else {
                        unset($currentHome[$sid]);
                    }
                }
                // Preserve catalog ordering for predictable hero & showcase layout.
                $homeList = [];
                foreach ($allIds as $sid) {
                    if (isset($currentHome[$sid])) {
                        $homeList[] = $sid;
                    }
                }
                foreach (array_keys($currentHome) as $sid) {
                    if (!in_array($sid, $homeList, true) && $validId($sid)) {
                        $homeList[] = $sid;
                    }
                }
                if (!$homeList) {
                    throw new HttpError(422, 'Choose at least one style for the home page, or reset to the default 12.');
                }
                $meta = Styles::homeMeta();
                $savedMeta = [];
                foreach ($homeList as $sid) {
                    if (isset($byId[$sid])) {
                        $savedMeta[$sid] = [(string) ($byId[$sid]['label'] ?? $sid), (string) ($byId[$sid]['blurb'] ?? '')];
                    } elseif (isset($meta[$sid])) {
                        $savedMeta[$sid] = $meta[$sid];
                    }
                }

                Settings::set('hidden_looks', implode(',', $hiddenList));
                Settings::set('home_looks', implode(',', $homeList));
                Settings::set('home_looks_meta', (string) json_encode($savedMeta, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
                self::log($me, 'Changed available styles', count($hiddenList) . ' hidden in app, ' . count($homeList) . ' on home');
                $back = '/admin/styles';
                $keep = [];
                foreach (['q', 'cat', 'engine'] as $k) {
                    $val = $post("keep_$k", 80);
                    if ($val !== '') {
                        $keep[$k] = $val;
                    }
                }
                if ($keep) {
                    $back .= '?' . http_build_query($keep);
                }
                self::go($back, 'Saved.');
                return;

            case 'model-price':
                if (!empty($_POST['delete'])) {
                    Db::run('DELETE FROM model_prices WHERE provider = ? AND model = ?', [$post('provider', 16), $post('model', 80)]);
                } else {
                    if ($post('model', 80) === '' || !is_numeric($post('in')) || !is_numeric($post('out'))) {
                        throw new HttpError(422, 'Fill in the model and both prices.');
                    }
                    Db::run('INSERT INTO model_prices (provider, model, input_usd, output_usd) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE input_usd = VALUES(input_usd), output_usd = VALUES(output_usd)', [$post('provider', 16), $post('model', 80), (float) $post('in'), (float) $post('out')]);
                }
                self::log($me, 'Changed model price', $post('model', 80));
                self::go('/admin/ai', 'Saved. New prices count from now on.');
                return;

            case 'content':
                if (!empty($_POST['preview'])) {
                    AdminPages::content($me, array_filter($_POST, 'is_string'));
                    return;
                }
                foreach (array_keys(AdminPages::CONTENT) as $k) {
                    if (isset($_POST[$k]) && is_string($_POST[$k])) {
                        Settings::set($k, mb_substr(trim($_POST[$k]), 0, 60000));
                    }
                }
                self::log($me, 'Changed content');
                self::go('/admin/content', 'Saved.');
                return;

            case 'email':
                $t = $post('template', 30);
                if (!isset(Mailer::TEMPLATES[$t])) {
                    throw new HttpError(404, 'No such email');
                }
                if (!empty($_POST['preview'])) {
                    AdminPages::emails($me, ['id' => $t, 'subject' => $post('subject'), 'text' => str_replace("\r", '', $post('text', 5000))]);
                    return;
                }
                $reset = !empty($_POST['reset']);
                Settings::set("mail_{$t}_subject", $reset ? '' : $post('subject'));
                Settings::set("mail_{$t}_text", $reset ? '' : str_replace("\r", '', $post('text', 5000)));
                self::log($me, 'Changed email', $t);
                self::go('/admin/emails', 'Saved.');
                return;

            case 'staff':
                $role = in_array($post('role', 10), ['user', 'support', 'admin'], true) ? $post('role', 10) : 'user';
                $u = Db::row('SELECT * FROM users WHERE email = ? AND verified_at IS NOT NULL', [strtolower($post('email'))]) ?? throw new HttpError(404, 'They need an account with a confirmed email first.');
                if ((int) $u['id'] === (int) $me['id']) {
                    throw new HttpError(409, 'You cannot change your own role.');
                }
                Db::run("UPDATE users SET role = ?, approval = 'approved' WHERE id = ?", [$role, $u['id']]);
                Db::run('DELETE FROM sessions WHERE user_id = ? AND is_admin = 1', [$u['id']]);
                self::log($me, 'Changed role', $u['email'], $role);
                self::go('/admin/staff', 'Saved.');
                return;

            case 'totp-on':
                $secret = (string) Crypto::open($post('secret', 400));
                $step = $secret === '' ? null : Totp::check($secret, $post('code', 12), 0);
                if ($step === null) {
                    throw new HttpError(422, 'That code does not match. Go back, check the key in your app, and enter the current code.');
                }
                Db::run('UPDATE users SET totp_secret = ?, totp_last = ? WHERE id = ?', [Crypto::seal($secret), $step, $me['id']]);
                self::log($me, 'Turned on two-step sign-in');
                self::go('/admin/security', 'Two-step sign-in is on.');
                return;

            case 'totp-off':
                Auth::checkLogin(['email' => $me['email'], 'password' => $_POST['password'] ?? '']);
                Db::run('UPDATE users SET totp_secret = NULL WHERE id = ?', [$me['id']]);
                self::log($me, 'Turned off two-step sign-in');
                self::go('/admin/security', 'Two-step sign-in is off.');
                return;
        }
        throw new HttpError(404, 'No such page');
    }

    /** Speaks a sentence in one voice and sends the recording to the browser. */
    private static function voiceSample(string $voice, string $text): void
    {
        $r = Voices::ask('POST', '/api/settings/pace-preview', ['voice' => $voice, 'text' => $text]);
        $j = json_decode((string) file_get_contents($r['body']), true);
        @unlink($r['body']);
        if ($r['status'] !== 200 || !preg_match('#^/settings/pace-preview\.(wav|mp3)$#', (string) ($j['audio'] ?? ''), $m)) {
            throw new HttpError(422, (string) ($j['error'] ?? 'That voice could not be played.'));
        }
        $a = Voices::ask('GET', "/api{$j['audio']}");
        header('Content-Type: ' . ($m[1] === 'mp3' ? 'audio/mpeg' : 'audio/wav'));
        header('Content-Length: ' . filesize($a['body']));
        readfile($a['body']);
        @unlink($a['body']);
    }

    private static function savePlan(array $me, int $id): void
    {
        $name = Http::str($_POST, 'name', 40) ?: throw new HttpError(422, 'Give the plan a name.');
        $v = [$name, Http::str($_POST, 'blurb', 200), self::num('sort'), empty($_POST['active']) ? 0 : 1, self::num('tokens', null), self::num('videos', null), max(10, min(300, self::num('max_seconds', 60))),
            max(50, self::num('storage_mb', 500)), max(1, self::num('retention_days', 14)), max(1, self::num('projects', 10)), min(100, self::num('priority')), empty($_POST['watermark']) ? 0 : 1];
        if ($id) {
            Db::run('UPDATE plans SET name = ?, blurb = ?, sort = ?, active = ?, tokens = ?, videos = ?, max_seconds = ?, storage_mb = ?, retention_days = ?, projects = ?, priority = ?, watermark = ? WHERE id = ?', [...$v, $id]);
        } else {
            $family = ($_POST['family'] ?? '') === 'own' ? 'own' : 'ours';
            Db::run('INSERT INTO plans (name, blurb, sort, active, tokens, videos, max_seconds, storage_mb, retention_days, projects, priority, watermark, family, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [...$v, $family, "$family-" . (trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($name)), '-') ?: 'plan') . '-' . bin2hex(random_bytes(2))]);
            $id = (int) Db::pdo()->lastInsertId();
        }
        if (!Db::value('SELECT is_free FROM plans WHERE id = ?', [$id])) {
            self::savePrices('plan', $id, ['month', 'year']);
            foreach (array_keys(Pay\Store::LABELS) as $store) {
                foreach (['month', 'year'] as $period) {
                    Db::run('DELETE FROM store_products WHERE store = ? AND plan_id = ? AND period = ?', [$store, $id, $period]);
                    if (($product = Http::str($_POST, "{$store}_$period", 120)) !== '') {
                        Db::run('REPLACE INTO store_products (store, product_id, plan_id, period) VALUES (?, ?, ?, ?)', [$store, $product, $id, $period]);
                    }
                }
            }
        }
        self::log($me, 'Saved plan', $name);
        self::go('/admin/plans', 'Saved. Customers who already pay keep their old price.');
    }

    private static function savePrices(string $item, int $id, array $periods): void
    {
        foreach ($periods as $period) {
            foreach (array_keys(Money::CURRENCIES) as $c) {
                $text = Http::str($_POST, "price_{$period}_$c", 20);
                $amount = $text === '' ? null : (Money::parse($text) ?? throw new HttpError(422, "\"$text\" is not a price. Write it like 4500 or 9.99."));
                Db::run('DELETE FROM prices WHERE item = ? AND item_id = ? AND period = ? AND currency = ?', [$item, $id, $period, $c]);
                if ($amount) {
                    Db::run('INSERT INTO prices (item, item_id, period, currency, amount) VALUES (?, ?, ?, ?, ?)', [$item, $id, $period, $c, $amount]);
                }
            }
        }
    }

    private static function savePayments(array $me): void
    {
        foreach (Billing::PROVIDERS as $p => [$class]) {
            Settings::set("{$p}_enabled", empty($_POST["{$p}_enabled"]) ? '0' : '1');
            Settings::set("{$p}_mode", ($_POST["{$p}_mode"] ?? '') === 'live' ? 'live' : 'test');
            Settings::set("{$p}_methods", implode(',', array_intersect(array_keys($class::methods()), (array) ($_POST["{$p}_methods"] ?? []))));
            foreach (['test', 'live'] as $mode) {
                foreach (array_keys($class::secrets()) as $k) {
                    if (($v = Http::str($_POST, "{$p}_{$mode}_$k", 400)) !== '') {
                        Settings::setSecret("{$p}_{$mode}_$k", $v);
                    }
                }
            }
        }
        foreach (array_keys(Money::CURRENCIES) as $c) {
            $p = Http::str($_POST, "currency_{$c}_provider", 16);
            Settings::set("currency_{$c}_provider", isset(Billing::PROVIDERS[$p]) ? $p : '-');
        }
        foreach (['google_package', 'apple_bundle', 'apple_issuer', 'apple_key_id'] as $k) {
            Settings::set($k, Http::str($_POST, $k, 120));
        }
        foreach (['google_service_account', 'apple_key'] as $k) {
            if (($v = Http::str($_POST, $k, 8000)) !== '') {
                Settings::setSecret($k, $v);
            }
        }
        foreach (array_keys(Pay\Store::LABELS) as $s) {
            Settings::set("{$s}_enabled", empty($_POST["{$s}_enabled"]) ? '0' : '1');
        }
        self::log($me, 'Changed payment settings');
        self::go('/admin/payment-settings', 'Saved.');
    }
}
