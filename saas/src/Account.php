<?php
namespace App;

final class Account
{
    public static function view(array $user): array
    {
        return [
            'user' => ['email' => $user['email'], 'name' => $user['name'], 'view' => $user['view'], 'hasPassword' => (bool) $user['password_hash'], 'google' => (bool) $user['google_sub']],
            'notify' => ['video' => (bool) $user['notify_video'], 'usage' => (bool) $user['notify_usage']],
            'switching' => self::pending($user),
            'unreadSupport' => (int) Db::value('SELECT COUNT(*) FROM reports WHERE user_id = ? AND seen = 0', [$user['id']]),
            'ai' => Ai::view($user),
            'plan' => Plan::view($user),
            'billing' => ['open' => Billing::currencies() !== [], 'currency' => Billing::defaultCurrency($user), 'receipts' => Billing::receipts((int) $user['id']),
                'stores' => array_values(array_filter(array_keys(Pay\Store::LABELS), Pay\Store::enabled(...))), 'storeAccount' => Pay\Store::accountId((int) $user['id'])],
            'storage' => ['used' => Engine::dirSize(Engine::userDir((int) $user['id'])), 'limit' => Plan::limits($user)['storage']],
            'videoDays' => Plan::limits($user)['retentionDays'],
        ];
    }

    /** A change of AI that is waiting for the paid period to end. */
    private static function pending(array $user): ?array
    {
        $sub = Plan::subscription((int) $user['id']);
        if (!$user['next_ai'] || !$sub) {
            return null;
        }
        return ['to' => $user['next_ai'], 'date' => str_replace(' ', 'T', $sub['period_end']) . 'Z'];
    }

    public static function update(array $user, array $in): void
    {
        $name = Http::str($in, 'name', 80);
        if (array_key_exists('name', $in) && $name === '') {
            throw new HttpError(422, 'Enter your name.');
        }
        $set = array_filter([
            'name' => $name ?: null,
            'view' => in_array($in['view'] ?? null, ['simple', 'pro'], true) ? $in['view'] : null,
            'notify_video' => isset($in['notifyVideo']) ? (int) (bool) $in['notifyVideo'] : null,
            'notify_usage' => isset($in['notifyUsage']) ? (int) (bool) $in['notifyUsage'] : null,
        ], fn ($v) => $v !== null);
        if ($set) {
            Db::run('UPDATE users SET ' . implode(' = ?, ', array_keys($set)) . ' = ? WHERE id = ?', [...array_values($set), $user['id']]);
        }
    }

    /** The page asked for, and how many fit on it. */
    public static function page(array $in): array
    {
        $per = min(50, max(1, (int) ($in['per'] ?? 20) ?: 20));
        return [max(1, (int) ($in['page'] ?? 1)), $per];
    }

    private static function typed(array $in): string
    {
        return is_string($in['q'] ?? null) ? mb_substr(trim($in['q']), 0, 100) : '';
    }

    public static function devices(array $user, array $in = []): array
    {
        $iso = fn (?string $t) => $t ? str_replace(' ', 'T', $t) . 'Z' : null;
        [$page, $per] = self::page($in);
        $from = 'sessions WHERE user_id = ? AND is_admin = 0 AND expires_at > UTC_TIMESTAMP()';
        $total = (int) Db::value("SELECT COUNT(*) FROM $from", [$user['id']]);
        $rows = Db::all("SELECT * FROM $from ORDER BY id = ? DESC, last_seen_at DESC, id LIMIT $per OFFSET " . ($page - 1) * $per, [$user['id'], $user['sid']]);
        return ['devices' => array_map(fn ($s) => ['name' => $s['device'] ?: 'A device', 'signedIn' => $iso($s['created_at']), 'lastUsed' => $iso($s['last_seen_at']), 'current' => $s['id'] === $user['sid']], $rows),
            'total' => $total, 'page' => $page, 'per' => $per];
    }

    /** What takes up the customer's storage, largest first. */
    public static function storage(array $user, array $in = []): array
    {
        $dir = Engine::userDir((int) $user['id']);
        $q = mb_strtolower(self::typed($in));
        $out = [];
        foreach (glob("$dir/projects/*", GLOB_ONLYDIR) ?: [] as $d) {
            $brief = json_decode((string) @file_get_contents("$d/brief.json"), true);
            $title = (string) ($brief['topic'] ?? basename($d));
            if ($q === '' || str_contains(mb_strtolower($title), $q)) {
                $out[] = ['slug' => basename($d), 'title' => $title, 'bytes' => Engine::dirSize($d)];
            }
        }
        usort($out, fn ($a, $b) => $b['bytes'] <=> $a['bytes'] ?: $a['slug'] <=> $b['slug']);
        [$page, $per] = self::page($in);
        return ['used' => Engine::dirSize($dir), 'limit' => Plan::limits($user)['storage'], 'videos' => array_slice($out, ($page - 1) * $per, $per), 'total' => count($out), 'page' => $page, 'per' => $per];
    }

    /** Everything we hold about them, in a file they can keep. Videos are downloaded from each video's own page. */
    public static function export(array $user): array
    {
        Http::rateLimit("export:{$user['id']}", 5, 3600);
        $id = (int) $user['id'];
        $videos = [];
        foreach (glob(Engine::userDir($id) . '/projects/*', GLOB_ONLYDIR) ?: [] as $dir) {
            $read = fn (string $f) => json_decode((string) @file_get_contents("$dir/$f"), true);
            $videos[] = ['id' => basename($dir), 'brief' => array_diff_key($read('brief.json') ?? [], ['assetsDir' => 1, 'docsDir' => 1]), 'script' => $read('script.json')];
        }
        return [
            'account' => ['name' => $user['name'], 'email' => $user['email'], 'created' => $user['created_at'], 'ai' => $user['ai_mode']],
            'videos' => $videos,
            'payments' => Billing::receipts($id),
            'messages' => Db::all('SELECT kind, body, reply, created_at, replied_at FROM reports WHERE user_id = ? ORDER BY id', [$id]),
        ];
    }

    public static function messages(array $user, array $in = []): array
    {
        [$page, $per] = self::page($in);
        $where = "user_id = ? AND kind = 'support'";
        $args = [$user['id']];
        if (($q = self::typed($in)) !== '') {
            $like = '%' . addcslashes($q, '%_\\') . '%';
            $where .= ' AND (body LIKE ? OR reply LIKE ?)';
            array_push($args, $like, $like);
        }
        $where .= ['answered' => ' AND reply IS NOT NULL', 'waiting' => ' AND reply IS NULL'][is_string($in['state'] ?? null) ? $in['state'] : ''] ?? '';
        $total = (int) Db::value("SELECT COUNT(*) FROM reports WHERE $where", $args);
        $rows = Db::all("SELECT id, slug, body, reply, created_at, replied_at, seen FROM reports WHERE $where ORDER BY id DESC LIMIT $per OFFSET " . ($page - 1) * $per, $args);
        Db::run('UPDATE reports SET seen = 1 WHERE user_id = ?', [$user['id']]);
        $iso = fn (?string $t) => $t ? str_replace(' ', 'T', $t) . 'Z' : null;
        return ['messages' => array_map(fn ($r) => ['text' => $r['body'], 'slug' => $r['slug'], 'sent' => $iso($r['created_at']), 'answer' => $r['reply'], 'answered' => $iso($r['replied_at']), 'new' => !$r['seen']], $rows),
            'total' => $total, 'page' => $page, 'per' => $per];
    }

    public static function delete(int $userId): void
    {
        if (Db::value("SELECT 1 FROM jobs WHERE user_id = ? AND state = 'running'", [$userId])) {
            Db::run("UPDATE jobs SET cancel = 1 WHERE user_id = ? AND state = 'running'", [$userId]);
            throw new HttpError(409, 'We are stopping the video being made. Try again in a few seconds.');
        }
        // Payment records stay for the books, without the link to the person's work; the plan stops, so no card is charged again.
        Db::run('DELETE FROM users WHERE id = ?', [$userId]); // sessions, jobs and keys go with it
        Engine::remove(Engine::userDir($userId));
    }

    /** What anyone may read before signing in. */
    public static function content(): array
    {
        $keys = ['intro_text', 'sample_video_url', 'announcement', 'offer_title', 'offer_text', 'privacy', 'terms', 'min_app_version'];
        $out = [];
        foreach ($keys as $k) {
            $out[$k] = Settings::get($k);
        }
        return $out + ['google' => Env::get('GOOGLE_CLIENT_ID') !== '', 'approval' => Settings::get('approval_needed') === '1', 'version' => Watch::version()];
    }

    public static function report(array $user, array $in): void
    {
        Http::rateLimit('report:' . $user['id'], 10, 3600);
        $body = Http::str($in, 'text', 1000);
        if ($body === '') {
            throw new HttpError(422, 'Tell us what was wrong.');
        }
        Db::run('INSERT INTO reports (user_id, email, slug, body) VALUES (?, ?, ?, ?)', [$user['id'], $user['email'], Http::str($in, 'slug', 81), $body]);
    }

    /** "Contact support" in the app. The project's last job goes along, so nobody has to describe an error message. */
    public static function support(array $user, array $in): void
    {
        Http::rateLimit('support:' . $user['id'], 10, 3600);
        $body = Http::str($in, 'text', 4000);
        if ($body === '') {
            throw new HttpError(422, 'Tell us what you need help with.');
        }
        $slug = Http::str($in, 'slug', 81);
        $job = $slug === '' ? null : Db::row('SELECT * FROM jobs WHERE user_id = ? AND slug = ? ORDER BY id DESC LIMIT 1', [$user['id'], $slug]);
        $details = 'App: ' . Http::str($in, 'app', 100) . "\nPlan: " . Plan::of($user)['code'];
        if ($job) {
            $details .= "\nLast job: #{$job['id']} {$job['stage']} {$job['state']} {$job['error']}\n" . implode("\n", array_slice(explode("\n", $job['log']), -15));
        }
        Db::run("INSERT INTO reports (user_id, email, kind, slug, body, details) VALUES (?, ?, 'support', ?, ?, ?)", [$user['id'], $user['email'], $slug, $body, mb_substr($details, 0, 15000)]);
        Mailer::alert('New support message', "{$user['email']}" . ($slug ? " about $slug" : '') . ":\n\n$body");
    }
}
