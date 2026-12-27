<?php
namespace App;

/** Long work (writing, voice, rendering) waits here until the cron worker picks it up. */
final class Jobs
{
    public static function enqueue(array $user, string $slug, string $stage, array $payload): array
    {
        if ($payload['ai'] ?? false) {
            Ai::env($user); // fail now, with a clear message, rather than after waiting in line
        }
        $id = 0;
        $lock = 'sharkjob' . $user['id'];
        if (!(int) Db::value('SELECT GET_LOCK(?, 5)', [$lock])) {
            throw new HttpError(409, 'One moment, then try again.');
        }
        try {
            $busy = Db::row("SELECT stage, slug FROM jobs WHERE user_id = ? AND state IN ('queued','running') LIMIT 1", [$user['id']]);
            if ($busy) {
                throw new HttpError(409, 'You already have something being made. It can continue while you edit; start this when it finishes.');
            }
            Db::run("INSERT INTO jobs (user_id, slug, stage, payload, log) VALUES (?, ?, ?, ?, '')", [$user['id'], $slug, $stage, json_encode($payload)]);
            $id = (int) Db::pdo()->lastInsertId();
        } finally {
            Db::run('SELECT RELEASE_LOCK(?)', [$lock]);
        }
        return self::view(Db::row('SELECT * FROM jobs WHERE id = ?', [$id]));
    }

    public static function latest(int $userId, ?string $slug = null): ?array
    {
        $row = $slug === null
            ? Db::row('SELECT * FROM jobs WHERE user_id = ? ORDER BY id DESC LIMIT 1', [$userId])
            : Db::row('SELECT * FROM jobs WHERE user_id = ? AND slug = ? ORDER BY id DESC LIMIT 1', [$userId, $slug]);
        return $row ? self::view($row) : null;
    }

    public static function cancel(int $userId, string $slug): void
    {
        Db::run("UPDATE jobs SET state = 'error', error = 'Cancelled by user', ended_at = UTC_TIMESTAMP() WHERE user_id = ? AND slug = ? AND state = 'queued'", [$userId, $slug]);
        Db::run("UPDATE jobs SET cancel = 1 WHERE user_id = ? AND slug = ? AND state = 'running'", [$userId, $slug]);
    }

    /** The shape the app already understands. A waiting job shows as running, with its place in line. */
    public static function view(array $j): array
    {
        $log = $j['log'] === '' ? [] : explode("\n", rtrim($j['log'], "\n"));
        if ($j['state'] === 'queued') {
            $ahead = (int) Db::value("SELECT COUNT(*) FROM jobs WHERE state IN ('queued','running') AND id < ?", [$j['id']]);
            $avg = (int) (Db::value("SELECT AVG(TIMESTAMPDIFF(SECOND, started_at, ended_at)) FROM jobs WHERE state = 'done' AND stage = ? AND ended_at > UTC_TIMESTAMP() - INTERVAL 7 DAY", [$j['stage']]) ?? 0);
            $eta = $avg > 0 ? ' About ' . max(1, (int) ceil(($ahead + 1) * $avg / 60)) . ' min.' : '';
            $log = [$ahead ? "Waiting in line: $ahead ahead of you.$eta" : "Starting within a minute.$eta"];
        }
        $iso = fn ($t) => $t ? str_replace(' ', 'T', $t) . 'Z' : null;
        return [
            'id' => (string) $j['id'], 'slug' => $j['slug'], 'stage' => $j['stage'],
            'state' => $j['state'] === 'queued' ? 'running' : $j['state'],
            'log' => array_slice($log, -200), 'error' => $j['error'], 'ok' => $j['ok'] === null ? null : (bool) $j['ok'],
            'startedAt' => $iso($j['started_at'] ?? $j['created_at']), 'endedAt' => $iso($j['ended_at']),
        ];
    }
}
