<?php
namespace App;

/** Tells the admin by email when customers are waiting and nothing is moving. */
final class Watch
{
    public static function queue(): void
    {
        $wait = Db::value("SELECT TIMESTAMPDIFF(MINUTE, MIN(created_at), UTC_TIMESTAMP()) FROM jobs WHERE state = 'queued'");
        $moving = Db::value("SELECT 1 FROM jobs WHERE (state = 'running' AND heartbeat_at > UTC_TIMESTAMP() - INTERVAL 5 MINUTE) OR ended_at > UTC_TIMESTAMP() - INTERVAL 15 MINUTE LIMIT 1");
        if ($wait !== null && $wait >= 15 && !$moving) {
            self::once('queue_stalled', 'The queue is stuck', "The oldest video has waited $wait minutes and nothing is being made. Check admin > Jobs and the worker log.");
        }
        $day = Db::row("SELECT COUNT(*) n, SUM(state = 'error' AND error NOT LIKE 'Cancelled%') bad FROM jobs WHERE ended_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR");
        if ((int) $day['bad'] >= 5 && $day['bad'] * 2 > $day['n']) {
            self::once('many_failures', 'Many jobs are failing', "{$day['bad']} of {$day['n']} jobs failed in the last hour. See admin > Jobs.");
        }
    }

    /** At most one email every 6 hours about the same thing. */
    private static function once(string $what, string $subject, string $text): void
    {
        if ((int) Settings::get("warned_$what") < time() - 21600) {
            Settings::set("warned_$what", (string) time());
            Mailer::alert($subject, $text);
        }
    }

    /** For the public status page, /health and update.sh. */
    public static function health(): array
    {
        $seen = Settings::get('worker_seen');
        $workerOk = $seen !== '' && strtotime("$seen UTC") > time() - 600;
        $wait = (int) Db::value("SELECT COALESCE(TIMESTAMPDIFF(MINUTE, MIN(created_at), UTC_TIMESTAMP()), 0) FROM jobs WHERE state = 'queued'");
        return ['ok' => true, 'version' => self::version(), 'worker' => $workerOk, 'waitMinutes' => $wait, 'maintenance' => Worker::paused()];
    }

    public static function version(): string
    {
        $r = @json_decode((string) @file_get_contents(dirname(__DIR__) . '/RELEASE.json'), true);
        return $r['version'] ?? (json_decode((string) @file_get_contents(dirname(__DIR__, 2) . '/package.json'), true)['version'] ?? 'dev');
    }
}
