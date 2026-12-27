<?php
namespace App;

final class Account
{
    public static function view(array $user): array
    {
        return [
            'user' => ['email' => $user['email'], 'name' => $user['name']],
            'ai' => Ai::view($user),
            'plan' => Plan::view($user),
            'billing' => ['open' => Billing::currencies() !== [], 'currency' => Billing::defaultCurrency($user), 'receipts' => Billing::receipts((int) $user['id']),
                'stores' => array_values(array_filter(array_keys(Pay\Store::LABELS), Pay\Store::enabled(...))), 'storeAccount' => Pay\Store::accountId((int) $user['id'])],
            'storage' => ['used' => Engine::dirSize(Engine::userDir((int) $user['id'])), 'limit' => Plan::limits($user)['storage']],
            'videoDays' => Plan::limits($user)['retentionDays'],
        ];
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
