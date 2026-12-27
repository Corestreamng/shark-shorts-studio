<?php
namespace App;

/** Long work (writing, voice, rendering) waits here until the cron worker picks it up. */
final class Jobs
{
    public const MAKES_VIDEO = ['build', 'render'];

    /** Paid plans go first, but everyone moves up a place for each 6 minutes they wait, so nobody waits for ever. */
    public const ORDER = 'priority + TIMESTAMPDIFF(MINUTE, created_at, UTC_TIMESTAMP()) / 6 DESC, id';

    public static function enqueue(array $user, string $slug, string $stage, array $payload): array
    {
        // Fail now, with a clear message, rather than after waiting in line.
        if ($payload['ai'] ?? false) {
            Ai::env($user);
        }
        if (in_array($stage, self::MAKES_VIDEO, true)) {
            Plan::checkVideo($user, $slug);
        }
        $priority = Plan::limits($user)['priority'];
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
            $hold = ($payload['ai'] ?? false) ? Plan::hold($user, $stage, 1440) : null;
            $ai = ($payload['ai'] ?? false) ? Ai::snapshot($user) : null;
            Db::run("INSERT INTO jobs (user_id, slug, stage, payload, priority, hold_id, log, ai) VALUES (?, ?, ?, ?, ?, ?, '', ?)", [$user['id'], $slug, $stage, json_encode($payload), $priority, $hold, $ai]);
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
        Db::run("DELETE h FROM holds h JOIN jobs j ON j.hold_id = h.id WHERE j.user_id = ? AND j.slug = ? AND j.state = 'queued'", [$userId, $slug]);
        Db::run("UPDATE jobs SET state = 'error', error = 'Cancelled by user', ended_at = UTC_TIMESTAMP() WHERE user_id = ? AND slug = ? AND state = 'queued'", [$userId, $slug]);
        Db::run("UPDATE jobs SET cancel = 1 WHERE user_id = ? AND slug = ? AND state = 'running'", [$userId, $slug]);
    }

    /** What went wrong and what to do next, for people who do not know what a quota or an exit code is. */
    public static function explain(string $error, bool $ours): string
    {
        return match (true) {
            (bool) preg_match('/quota|429|rate.?limit|credit|RESOURCE_EXHAUSTED|insufficient/i', $error) => $ours
                ? 'Our AI is very busy right now. This did not use up any of your plan. Try again in a few minutes.'
                : 'Your AI account says it is out of credit or has had too many requests. Check its billing page, or wait a minute, then try again.',
            (bool) preg_match('/\b(401|403)\b|API key not valid|invalid.*key|unauthorized/i', $error) => $ours
                ? 'Our AI is not answering right now. We have been told about it. Try again a little later.'
                : 'Your AI account did not accept the saved key. Paste a new key in Settings, under AI and plan, then try again.',
            (bool) preg_match('/\b(5\d\d|overloaded|timed? ?out|ECONN|fetch failed|socket)\b/i', $error) => 'The AI took too long to answer. Try again. It usually works the second time.',
            (bool) preg_match('/EAGAIN|Target crashed|ENOSPC|out of memory|SIGKILL|spawn /i', $error) => 'Our video maker ran out of room. This did not use up any of your plan. Try again in a few minutes.',
            $error === '' || preg_match('/[\/\\\\][\w.-]+[\/\\\\]|Error:|undefined|at \w+ \(|Unexpected token/', $error) => 'Something went wrong on our side while making this. It did not use up any of your plan. Try again, or contact support if it happens twice.',
            default => $error,
        };
    }

    /** The shape the app already understands. A waiting job shows as running, with its place in line. */
    public static function view(array $j): array
    {
        $log = $j['log'] === '' ? [] : explode("\n", rtrim($j['log'], "\n"));
        $avg = (int) (Db::value("SELECT AVG(TIMESTAMPDIFF(SECOND, started_at, ended_at)) FROM jobs WHERE state = 'done' AND stage = ? AND ended_at > UTC_TIMESTAMP() - INTERVAL 7 DAY", [$j['stage']]) ?? 0);
        $ahead = 0;
        $left = null; // seconds, only when there is something real to base it on
        if ($j['state'] === 'queued') {
            $ahead = (int) Db::value("SELECT COUNT(*) FROM jobs WHERE state = 'running'") + array_search((int) $j['id'], array_map('intval', array_column(Db::all("SELECT id FROM jobs WHERE state = 'queued' ORDER BY " . self::ORDER), 'id')), true);
            $left = $avg > 0 ? ($ahead + 1) * $avg : null;
            $eta = $left ? ' About ' . max(1, (int) ceil($left / 60)) . ' min.' : '';
            $log = [$ahead ? "Waiting in line: $ahead ahead of you.$eta" : "Starting within a minute.$eta"];
        } elseif ($j['state'] === 'running' && $avg > 0 && $j['started_at']) {
            $left = max(0, $avg - (time() - strtotime($j['started_at'] . ' UTC')));
        }
        $iso = fn ($t) => $t ? str_replace(' ', 'T', $t) . 'Z' : null;
        return [
            'id' => (string) $j['id'], 'slug' => $j['slug'], 'stage' => $j['stage'],
            'state' => $j['state'] === 'queued' ? 'running' : $j['state'],
            'waiting' => $j['state'] === 'queued', 'ahead' => $ahead, 'secondsLeft' => $left,
            'log' => array_slice($log, -200), 'error' => $j['error'], 'ok' => $j['ok'] === null ? null : (bool) $j['ok'],
            'startedAt' => $iso($j['started_at'] ?? $j['created_at']), 'endedAt' => $iso($j['ended_at']),
        ];
    }
}
