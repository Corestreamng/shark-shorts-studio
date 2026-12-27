<?php
namespace App;

/** Server-rendered dashboard at /admin. Cookie session + CSRF token on every change. */
final class Admin
{
    private const COOKIE = 'ssadmin';

    private static function url(string $p): string
    {
        return rtrim((string) parse_url(Env::get('APP_URL'), PHP_URL_PATH), '/') . $p;
    }

    private static function cookie(string $value, int $expires): void
    {
        setcookie(self::COOKIE, $value, ['expires' => $expires, 'path' => self::url('/admin'), 'httponly' => true, 'samesite' => 'Strict', 'secure' => str_starts_with(Env::get('APP_URL'), 'https://')]);
    }

    public static function handle(string $method, string $path): void
    {
        $token = $_COOKIE[self::COOKIE] ?? '';
        $me = is_string($token) && $token !== '' ? Auth::fromToken($token) : null;
        if ($path === '/admin/login' && $method === 'POST') {
            $s = Auth::login($_POST);
            if (Db::value('SELECT role FROM users WHERE email = ?', [$s['user']['email']]) !== 'admin') {
                throw new HttpError(403, 'Not an administrator.');
            }
            self::cookie($s['token'], time() + 43200);
            self::go('/admin');
            return;
        }
        if (!$me || $me['role'] !== 'admin') {
            Http::page('Admin sign in', '<form method="post" action="' . self::url('/admin/login') . '"><label>Email<br><input name="email" type="email" required></label><label>Password<br><input name="password" type="password" required></label><button>Sign in</button></form>', $path === '/admin' ? 200 : 401);
            return;
        }
        if ($method === 'POST') {
            if (!hash_equals($me['csrf'], (string) ($_POST['csrf'] ?? ''))) {
                throw new HttpError(403, 'This page expired. Go back and reload.');
            }
            self::act($me, $path);
            return;
        }
        match ($path) {
            '/admin' => self::users($me),
            '/admin/jobs' => self::jobs($me),
            '/admin/offer' => self::offer($me),
            '/admin/content' => self::content($me),
            '/admin/reports' => self::reports($me),
            default => throw new HttpError(404, 'No such page'),
        };
    }

    private static function go(string $to): void
    {
        header('Location: ' . self::url($to), true, 303);
    }

    private static function form(array $me, string $action, string $inner): string
    {
        return '<form method="post" action="' . self::url($action) . '"><input type="hidden" name="csrf" value="' . Http::e($me['csrf']) . '">' . $inner . '</form>';
    }

    private static function page(array $me, string $title, string $body): void
    {
        $nav = '<nav>';
        foreach (['/admin' => 'Users and usage', '/admin/jobs' => 'Jobs', '/admin/offer' => 'Offering and AI writer', '/admin/content' => 'Content', '/admin/reports' => 'Reports'] as $p => $l) {
            $nav .= '<a href="' . self::url($p) . '">' . $l . '</a>';
        }
        Http::page($title, $nav . self::form($me, '/admin/logout', '<button>Sign out</button>') . '</nav>' . $body);
    }

    private static function table(array $head, array $rows): string
    {
        $h = '<div class="wrap"><table><tr><th>' . implode('</th><th>', array_map([Http::class, 'e'], $head)) . '</th></tr>';
        foreach ($rows as $r) {
            $h .= '<tr><td>' . implode('</td><td>', $r) . '</td></tr>';
        }
        return $h . '</table></div>';
    }

    private static function users(array $me): void
    {
        $month = "created_at >= DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01')";
        $totals = Db::all("SELECT source, provider, model, COUNT(*) calls, SUM(input_tokens) i, SUM(output_tokens) o FROM usage_events WHERE $month GROUP BY source, provider, model ORDER BY source, i DESC");
        $q = mb_substr((string) ($_GET['q'] ?? ''), 0, 100);
        $users = Db::all(
            "SELECT u.*, (SELECT COALESCE(SUM(input_tokens+output_tokens),0) FROM usage_events e WHERE e.user_id=u.id AND e.source='ours' AND e.$month) ours, "
            . "(SELECT COALESCE(SUM(input_tokens+output_tokens),0) FROM usage_events e WHERE e.user_id=u.id AND e.source='own' AND e.$month) own "
            . 'FROM users u WHERE email LIKE ? ORDER BY u.id DESC LIMIT 100',
            ['%' . addcslashes($q, '%_\\') . '%']
        );
        $body = '<p><b>' . (int) Db::value('SELECT COUNT(*) FROM users') . '</b> accounts. Our AI this month: <b>' . number_format(Ai::used()) . '</b> of ' . number_format((int) Settings::get('global_monthly_cap')) . ' tokens.</p>';
        $body .= '<h2>AI use this month</h2>' . self::table(['Paid by', 'Provider', 'Model', 'Calls', 'Tokens in', 'Tokens out'], array_map(fn ($t) => [
            $t['source'] === 'ours' ? 'Us' : 'User', Http::e($t['provider']), Http::e($t['model']), (int) $t['calls'], number_format((int) $t['i']), number_format((int) $t['o']),
        ], $totals));
        $body .= '<h2>Users</h2><form method="get"><input name="q" placeholder="Search email" value="' . Http::e($q) . '"> <button>Search</button></form>';
        $body .= self::table(['Email', 'AI', 'Ours (month)', 'Own (month)', 'Allowance', 'Storage', 'Last seen', 'Status'], array_map(function ($u) use ($me) {
            $id = '<input type="hidden" name="id" value="' . (int) $u['id'] . '">';
            return [
                Http::e($u['email']) . ($u['role'] === 'admin' ? ' (admin)' : '') . ($u['verified_at'] ? '' : ' <i>unconfirmed</i>'),
                $u['ai_mode'] === 'own' ? 'Own ' . Http::e($u['ai_provider']) : 'Ours',
                number_format((int) $u['ours']), number_format((int) $u['own']),
                self::form($me, '/admin/allowance', $id . '<input name="allowance" size="9" placeholder="default" value="' . Http::e($u['token_allowance']) . '"> <button>Set</button>'),
                round(Engine::dirSize(Engine::userDir((int) $u['id'])) / 1048576) . ' MB',
                Http::e($u['last_seen_at'] ?? 'never'),
                self::form($me, '/admin/suspend', $id . '<input type="hidden" name="on" value="' . ($u['suspended'] ? 0 : 1) . '"><button>' . ($u['suspended'] ? 'Restore' : 'Suspend') . '</button>'),
            ];
        }, $users));
        self::page($me, 'Users and usage', $body);
    }

    private static function jobs(array $me): void
    {
        $rows = Db::all('SELECT j.*, u.email FROM jobs j JOIN users u ON u.id=j.user_id ORDER BY j.id DESC LIMIT 100');
        $body = self::table(['#', 'User', 'Project', 'Step', 'State', 'Created', 'Seconds', 'Problem', ''], array_map(fn ($j) => [
            (int) $j['id'], Http::e($j['email']), Http::e($j['slug']), Http::e($j['stage']), Http::e($j['state']), Http::e($j['created_at']),
            $j['started_at'] && $j['ended_at'] ? strtotime($j['ended_at']) - strtotime($j['started_at']) : '',
            Http::e($j['error']),
            in_array($j['state'], ['queued', 'running'], true) ? self::form($me, '/admin/cancel', '<input type="hidden" name="id" value="' . (int) $j['id'] . '"><button>Cancel</button>') : '',
        ], $rows));
        self::page($me, 'Jobs', $body);
    }

    private static function field(string $k, string $label, bool $long = false): string
    {
        $v = Http::e(Settings::get($k));
        return "<label>$label<br>" . ($long ? "<textarea name=\"$k\">$v</textarea>" : "<input name=\"$k\" size=\"60\" value=\"$v\">") . '</label>';
    }

    private const OFFER = ['signups_open', 'offer_title', 'offer_text', 'free_allowance', 'global_monthly_cap', 'ai_provider', 'ai_model'];
    private const CONTENT = ['intro_text', 'sample_video_url', 'announcement', 'hidden_looks', 'privacy', 'terms'];

    private static function offer(array $me): void
    {
        $keys = '';
        foreach (Ai::PROVIDERS as $id => $p) {
            $keys .= Http::e($p['label']) . ': ' . (Env::get('SERVER_' . $p['keyEnv']) !== '' ? 'key set' : 'no key in .env') . '<br>';
        }
        $opts = '';
        foreach (Ai::PROVIDERS as $id => $p) {
            $opts .= "<option value=\"$id\"" . (Settings::get('ai_provider') === $id ? ' selected' : '') . '>' . Http::e($p['label']) . '</option>';
        }
        self::page($me, 'Offering and AI writer', "<p>$keys</p>" . self::form($me, '/admin/offer',
            '<label>Who can sign up<br><select name="signups_open"><option value="0">Invited addresses only (ALLOWED_EMAILS in .env)</option><option value="1"' . (Settings::get('signups_open') === '1' ? ' selected' : '') . '>Anyone (read the rendering warning in the README first)</option></select></label>'
            . self::field('offer_title', 'Name of our offer') . self::field('offer_text', 'What it includes', true)
            . self::field('free_allowance', 'Free tokens per user per month') . self::field('global_monthly_cap', 'Most tokens all users together may spend on our key per month')
            . "<label>Shared AI writer<br><select name=\"ai_provider\">$opts</select></label>" . self::field('ai_model', 'Model') . '<button>Save</button>'));
    }

    private static function content(array $me): void
    {
        self::page($me, 'Content', self::form($me, '/admin/content',
            self::field('intro_text', 'Intro line', true) . self::field('sample_video_url', 'Sample video (https link to an MP4)')
            . self::field('announcement', 'Announcement (empty hides it)', true) . self::field('hidden_looks', 'Looks to hide (ids, comma separated)')
            . self::field('privacy', 'Privacy policy', true) . self::field('terms', 'Terms', true) . '<button>Save</button>'));
    }

    private static function reports(array $me): void
    {
        $rows = Db::all('SELECT r.*, u.email FROM reports r LEFT JOIN users u ON u.id=r.user_id ORDER BY r.resolved, r.id DESC LIMIT 100');
        self::page($me, 'Reports', self::table(['When', 'User', 'Project', 'Report', ''], array_map(fn ($r) => [
            Http::e($r['created_at']), Http::e($r['email'] ?? 'deleted'), Http::e($r['slug']), Http::e($r['body']),
            $r['resolved'] ? 'done' : self::form($me, '/admin/resolve', '<input type="hidden" name="id" value="' . (int) $r['id'] . '"><button>Mark done</button>'),
        ], $rows)));
    }

    private static function act(array $me, string $path): void
    {
        $id = (int) ($_POST['id'] ?? 0);
        switch ($path) {
            case '/admin/logout':
                Auth::logout($me);
                self::cookie('', 1);
                self::go('/admin');
                return;
            case '/admin/allowance':
                $v = trim((string) ($_POST['allowance'] ?? ''));
                Db::run('UPDATE users SET token_allowance = ? WHERE id = ?', [$v === '' ? null : max(0, (int) $v), $id]);
                self::go('/admin');
                return;
            case '/admin/suspend':
                if ($id !== (int) $me['id']) {
                    $on = empty($_POST['on']) ? 0 : 1;
                    Db::run('UPDATE users SET suspended = ? WHERE id = ?', [$on, $id]);
                    if ($on) {
                        Db::run('DELETE FROM sessions WHERE user_id = ?', [$id]);
                        Db::run("UPDATE jobs SET cancel = 1 WHERE user_id = ? AND state = 'running'", [$id]);
                        Db::run("UPDATE jobs SET state = 'error', error = 'Account suspended' WHERE user_id = ? AND state = 'queued'", [$id]);
                    }
                }
                self::go('/admin');
                return;
            case '/admin/cancel':
                Db::run("UPDATE jobs SET state = 'error', error = 'Cancelled by support', ended_at = UTC_TIMESTAMP() WHERE id = ? AND state = 'queued'", [$id]);
                Db::run("UPDATE jobs SET cancel = 1 WHERE id = ? AND state = 'running'", [$id]);
                self::go('/admin/jobs');
                return;
            case '/admin/resolve':
                Db::run('UPDATE reports SET resolved = 1 WHERE id = ?', [$id]);
                self::go('/admin/reports');
                return;
            case '/admin/offer':
            case '/admin/content':
                foreach ($path === '/admin/offer' ? self::OFFER : self::CONTENT as $k) {
                    if (isset($_POST[$k]) && is_string($_POST[$k])) {
                        Settings::set($k, mb_substr(trim($_POST[$k]), 0, 15000));
                    }
                }
                self::go($path);
                return;
        }
        throw new HttpError(404, 'No such page');
    }
}
