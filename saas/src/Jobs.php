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
                $what = self::stageLabel((string) $busy['stage']);
                $name = self::projectTitle((int) $user['id'], (string) $busy['slug']);
                throw new HttpError(409, "We are already working on \"$name\" ($what). You can open or cancel it from your home screen.");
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

    /** Plain SaaS-friendly name for each stage (never internal ids). */
    public static function stageLabel(string $stage): string
    {
        return match ($stage) {
            'build', 'render' => 'Making your video',
            'draft' => 'Making a quick preview',
            'script' => 'Writing your script',
            'review' => 'Checking facts and flow',
            'polish' => 'Improving your script',
            'variants' => 'Writing hook ideas',
            'compare' => 'Comparing options',
            'voice' => 'Recording narration',
            'visuals' => 'Drawing your scenes',
            'stills' => 'Preparing scene pictures',
            'compose' => 'Putting scenes and voice together',
            'look' => 'Checking how scenes look',
            'qa' => 'Running final checks',
            'meta' => 'Preparing title and description',
            'redraw' => 'Redrawing a scene',
            default => 'Working on your video',
        };
    }

    /** Human-readable video title without spawning Node (reads brief.json / script.json directly). */
    public static function projectTitle(int $userId, string $slug): string
    {
        if (preg_match('/^[a-z0-9][a-z0-9-]{0,80}$/', $slug)) {
            $dir = Engine::userDir($userId) . "/projects/$slug";
            $script = is_file("$dir/script.json") ? json_decode((string) @file_get_contents("$dir/script.json"), true) : null;
            if (is_array($script) && !empty($script['title'])) {
                return mb_substr(trim((string) $script['title']), 0, 120);
            }
            $brief = is_file("$dir/brief.json") ? json_decode((string) @file_get_contents("$dir/brief.json"), true) : null;
            if (is_array($brief) && !empty($brief['topic'])) {
                return mb_substr(trim((string) $brief['topic']), 0, 120);
            }
        }
        $clean = preg_replace('/^\d{4}-\d{2}-\d{2}-/', '', $slug);
        return ucfirst(trim(str_replace('-', ' ', (string) $clean))) ?: 'Your video';
    }

    public static function latest(int $userId, ?string $slug = null): ?array
    {
        if ($slug === null) {
            // Prefer any active queued/running job so a customer never loses sight of what is running right now.
            $row = Db::row("SELECT * FROM jobs WHERE user_id = ? ORDER BY FIELD(state, 'running', 'queued') DESC, id DESC LIMIT 1", [$userId]);
        } else {
            $row = Db::row('SELECT * FROM jobs WHERE user_id = ? AND slug = ? ORDER BY id DESC LIMIT 1', [$userId, $slug]);
        }
        return $row ? self::view($row) : null;
    }

    /** @return array[] up to $limit jobs for this user, active (running/queued) first, then newest */
    public static function recent(int $userId, int $limit = 5): array
    {
        $n = max(1, min(15, $limit));
        $rows = Db::all("SELECT * FROM jobs WHERE user_id = ? ORDER BY FIELD(state, 'running', 'queued') DESC, id DESC LIMIT $n", [$userId]);
        return array_map(self::view(...), $rows);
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
            (bool) preg_match('/EAGAIN|Target (?:crashed|closed)|Protocol error|beginFrame|ENOSPC|out of memory|SIGKILL|spawn |no progress, stopped|render failed/i', $error) => 'Our video maker was interrupted while the server was busy. This did not use up any of your plan. Try again in a minute.',
            $error === '' || preg_match('/[\/\\\\][\w.-]+[\/\\\\]|Error:|undefined|at \w+ \(|Unexpected token|hyperframes|chromium/i', $error) => 'Something went wrong on our side while making this. It did not use up any of your plan. Try again, or contact support if it happens twice.',
            default => $error,
        };
    }

    /** Turn raw engine lines into calm, helpful progress for customers (full raw logs stay in Admin and self-host). */
    private static function plainProgress(array $raw): array
    {
        $out = [];
        $push = function (string $msg) use (&$out): void {
            if ($msg !== '' && end($out) !== $msg) {
                $out[] = $msg;
            }
        };
        foreach ($raw as $line) {
            $l = trim($line);
            if ($l === '') {
                continue;
            }
            if (preg_match('/^▶\s*script\b/i', $l)) {
                $push('Writing your script…');
            } elseif (preg_match('/^▶\s*review\b/i', $l)) {
                $push('Checking facts and flow…');
            } elseif (preg_match('/^▶\s*voice\b/i', $l)) {
                $push('Recording narration…');
            } elseif (preg_match('/^▶\s*visuals\b/i', $l)) {
                $push('Preparing your scenes…');
            } elseif (preg_match('/^▶\s*compose\b/i', $l)) {
                $push('Putting scenes, voice and captions together…');
            } elseif (preg_match('/^▶\s*look\b/i', $l)) {
                $push('Checking how each scene looks…');
            } elseif (preg_match('/^▶\s*render\b/i', $l)) {
                $push('Making your video. You can close this page and come back.');
            } elseif (preg_match('/^render still running\s*\(([^)]+)\)/i', $l, $m)) {
                $push("Still making your video ({$m[1]}). You can close this page.");
            } elseif (preg_match('/starting the drawing again/i', $l)) {
                $push('Taking a moment to restart the video maker…');
            } elseif (preg_match('/creating silent video|creating audio-only/i', $l)) {
                $push('Finishing your download files…');
            } elseif (preg_match('/^▶\s*qa\b/i', $l)) {
                $push('Running final checks…');
            } elseif (preg_match('/^▶\s*meta\b/i', $l)) {
                $push('Preparing title, description and captions…');
            } elseif (preg_match('/drawing\s+(\d+)\s+scene/i', $l, $m)) {
                $push("Drawing {$m[1]} scene" . ($m[1] === '1' ? '' : 's') . '…');
            }
        }
        return $out ? array_slice($out, -20) : ['Working on your video…'];
    }

    /** The shape the app already understands. A waiting job shows as running, with its place in line. */
    public static function view(array $j): array
    {
        $rawLog = $j['log'] === '' ? [] : explode("\n", rtrim($j['log'], "\n"));
        $log = $j['state'] === 'error' ? [] : self::plainProgress($rawLog);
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
            'title' => self::projectTitle((int) $j['user_id'], (string) $j['slug']),
            'stageLabel' => self::stageLabel((string) $j['stage']),
            'state' => $j['state'] === 'queued' ? 'running' : $j['state'],
            'waiting' => $j['state'] === 'queued', 'ahead' => $ahead, 'secondsLeft' => $left,
            'log' => $log, 'error' => $j['error'], 'ok' => $j['ok'] === null ? null : (bool) $j['ok'],
            'startedAt' => $iso($j['started_at'] ?? $j['created_at']), 'endedAt' => $iso($j['ended_at']),
        ];
    }
}
