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

    public static function devices(array $user): array
    {
        $iso = fn (?string $t) => $t ? str_replace(' ', 'T', $t) . 'Z' : null;
        return ['devices' => array_map(fn ($s) => ['name' => $s['device'] ?: 'A device', 'signedIn' => $iso($s['created_at']), 'lastUsed' => $iso($s['last_seen_at']), 'current' => $s['id'] === $user['sid']],
            Db::all('SELECT * FROM sessions WHERE user_id = ? AND is_admin = 0 AND expires_at > UTC_TIMESTAMP() ORDER BY last_seen_at DESC', [$user['id']]))];
    }

    /** What takes up the customer's storage, largest first. */
    public static function storage(array $user): array
    {
        $out = [];
        foreach (glob(Engine::userDir((int) $user['id']) . '/projects/*', GLOB_ONLYDIR) ?: [] as $dir) {
            $brief = json_decode((string) @file_get_contents("$dir/brief.json"), true);
            $out[] = ['slug' => basename($dir), 'title' => (string) ($brief['topic'] ?? basename($dir)), 'bytes' => Engine::dirSize($dir)];
        }
        usort($out, fn ($a, $b) => $b['bytes'] <=> $a['bytes']);
        return ['used' => Engine::dirSize(Engine::userDir((int) $user['id'])), 'limit' => Plan::limits($user)['storage'], 'videos' => $out];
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

    public static function messages(array $user): array
    {
        $rows = Db::all("SELECT id, slug, body, reply, created_at, replied_at, seen FROM reports WHERE user_id = ? AND kind = 'support' ORDER BY id DESC LIMIT 50", [$user['id']]);
        Db::run('UPDATE reports SET seen = 1 WHERE user_id = ?', [$user['id']]);
        $iso = fn (?string $t) => $t ? str_replace(' ', 'T', $t) . 'Z' : null;
        return ['messages' => array_map(fn ($r) => ['text' => $r['body'], 'slug' => $r['slug'], 'sent' => $iso($r['created_at']), 'answer' => $r['reply'], 'answered' => $iso($r['replied_at']), 'new' => !$r['seen']], $rows)];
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
