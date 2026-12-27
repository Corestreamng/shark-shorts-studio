<?php
namespace App;

final class Account
{
    public static function view(array $user): array
    {
        return [
            'user' => ['email' => $user['email'], 'name' => $user['name']],
            'ai' => Ai::view($user),
            'storage' => ['used' => Engine::dirSize(Engine::userDir((int) $user['id'])), 'limit' => Env::int('STORAGE_QUOTA_MB', 500) * 1048576],
            'videoDays' => Env::int('VIDEO_RETENTION_DAYS', 30),
        ];
    }

    public static function delete(int $userId): void
    {
        if (Db::value("SELECT 1 FROM jobs WHERE user_id = ? AND state = 'running'", [$userId])) {
            Db::run("UPDATE jobs SET cancel = 1 WHERE user_id = ? AND state = 'running'", [$userId]);
            throw new HttpError(409, 'We are stopping the video being made. Try again in a few seconds.');
        }
        Db::run('DELETE FROM users WHERE id = ?', [$userId]); // sessions, jobs and keys go with it
        Engine::remove(Engine::userDir($userId));
    }

    /** What anyone may read before signing in. */
    public static function content(): array
    {
        $keys = ['intro_text', 'sample_video_url', 'announcement', 'offer_title', 'offer_text', 'privacy', 'terms'];
        $out = [];
        foreach ($keys as $k) {
            $out[$k] = Settings::get($k);
        }
        return $out + ['google' => Env::get('GOOGLE_CLIENT_ID') !== ''];
    }

    public static function report(array $user, array $in): void
    {
        Http::rateLimit('report:' . $user['id'], 10, 3600);
        $body = Http::str($in, 'text', 1000);
        if ($body === '') {
            throw new HttpError(422, 'Tell us what was wrong.');
        }
        Db::run('INSERT INTO reports (user_id, slug, body) VALUES (?, ?, ?)', [$user['id'], Http::str($in, 'slug', 81), $body]);
    }
}
