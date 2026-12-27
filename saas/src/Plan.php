<?php
namespace App;

/**
 * What an account may do. This is the only place that decides it: the website, the app, the queue and the
 * renderer all ask here, and none of them keep limits of their own.
 */
final class Plan
{
    /** A finished video can be made again this many times (a typo, another voice) before it counts as a new one. */
    private const FREE_REMAKES = 5;

    public static function subscription(int $userId): ?array
    {
        return Db::row("SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active','past_due') ORDER BY id DESC LIMIT 1", [$userId]);
    }

    /** The plan row that applies now. Without a subscription, the free plan of the AI they chose. */
    public static function of(array $user, ?array $sub = null): array
    {
        $sub ??= self::subscription((int) $user['id']);
        return ($sub ? Db::row('SELECT * FROM plans WHERE id = ?', [$sub['plan_id']]) : null)
            ?? Db::row('SELECT * FROM plans WHERE is_free = 1 AND family = ? ORDER BY sort LIMIT 1', [$user['ai_mode']])
            ?? throw new \RuntimeException('No free plan exists. Run bin/migrate.php.');
    }

    /** Limits count per month: from the day of payment for subscribers (also on yearly plans), else the calendar month. */
    public static function month(?array $sub, ?int $now = null): array
    {
        $now ??= time();
        if (!$sub) {
            return [gmdate('Y-m-01 00:00:00', $now), gmdate('Y-m-01 00:00:00', strtotime(gmdate('Y-m-01', $now) . ' +1 month UTC'))];
        }
        $start = strtotime($sub['period_start'] . ' UTC');
        for ($n = 0; self::addMonths($start, $n + 1) <= $now && $n < 1200; $n++);
        return [gmdate('Y-m-d H:i:s', self::addMonths($start, $n)), gmdate('Y-m-d H:i:s', self::addMonths($start, $n + 1))];
    }

    /** Jan 31 + 1 month is Feb 28, not Mar 3. */
    public static function addMonths(int $t, int $n): int
    {
        $first = strtotime(gmdate('Y-m-01', $t) . " +$n month UTC");
        $day = min((int) gmdate('j', $t), (int) gmdate('t', $first));
        return $first + ($day - 1) * 86400 + $t % 86400;
    }

    /** Everything about an account's limits and use, in one array. */
    public static function limits(array $user): array
    {
        $id = (int) $user['id'];
        $sub = self::subscription($id);
        $p = self::of($user, $sub);
        [$from, $to] = self::month($sub);
        // Admin can raise or lower the token cap for one customer.
        $cap = $user['ai_mode'] === 'ours' && $user['token_allowance'] !== null ? (int) $user['token_allowance'] : ($p['tokens'] === null ? null : (int) $p['tokens']);
        $source = $p['family'] === 'own' ? 'own' : 'ours';
        $used = (int) Db::value('SELECT COALESCE(SUM(input_tokens + output_tokens), 0) FROM usage_events WHERE user_id = ? AND source = ? AND charged = 1 AND created_at >= ?', [$id, $source, $from]);
        $videos = self::videosSince($id, $from);
        $credit = Db::row('SELECT credit_tokens, credit_videos FROM users WHERE id = ?', [$id]);
        return [
            'plan' => $p, 'sub' => $sub, 'from' => $from, 'to' => $to, 'source' => $source,
            'tokens' => $cap, 'tokensUsed' => $used, 'creditTokens' => max(0, (int) $credit['credit_tokens']),
            'tokensLeft' => $cap === null ? null : max(0, $cap - $used) + max(0, (int) $credit['credit_tokens']),
            'videos' => $p['videos'] === null ? null : (int) $p['videos'], 'videosUsed' => $videos, 'creditVideos' => max(0, (int) $credit['credit_videos']),
            'videosLeft' => $p['videos'] === null ? null : max(0, $p['videos'] - $videos) + max(0, (int) $credit['credit_videos']),
            'maxSeconds' => (int) $p['max_seconds'], 'storage' => (int) $p['storage_mb'] * 1048576, 'retentionDays' => (int) $p['retention_days'],
            'projects' => (int) $p['projects'], 'priority' => (int) $p['priority'], 'watermark' => (bool) $p['watermark'],
        ];
    }

    private static function videosSince(int $userId, string $from): int
    {
        return (int) Db::value('SELECT COALESCE(SUM(n), 0) FROM (SELECT CEIL(COUNT(*) / ?) n FROM renders WHERE user_id = ? AND created_at >= ? GROUP BY slug) x', [self::FREE_REMAKES + 1, $userId, $from]);
    }

    /** Would making this project's video now use up one of the month's videos? */
    private static function usesOne(int $userId, string $slug, string $from): bool
    {
        return (int) Db::value('SELECT COUNT(*) FROM renders WHERE user_id = ? AND slug = ? AND created_at >= ?', [$userId, $slug, $from]) % (self::FREE_REMAKES + 1) === 0;
    }

    public static function checkVideo(array $user, string $slug): void
    {
        $l = self::limits($user);
        if ($l['videosLeft'] !== null && $l['videosLeft'] < 1 && self::usesOne((int) $user['id'], $slug, $l['from'])) {
            throw new HttpError(402, "You have made all {$l['videos']} videos your {$l['plan']['name']} plan covers this month. You get more on " . self::day($l['to']) . '.', ['limit' => 'videos']);
        }
    }

    /** Called once a new video file exists. Beyond the plan's videos, extra ones the customer bought are used. */
    public static function countVideo(array $user, string $slug): void
    {
        $l = self::limits($user);
        $new = self::usesOne((int) $user['id'], $slug, $l['from']);
        Db::run('INSERT INTO renders (user_id, slug) VALUES (?, ?)', [$user['id'], $slug]);
        if ($new && $l['videos'] !== null && $l['videosUsed'] >= $l['videos']) {
            Db::run('UPDATE users SET credit_videos = GREATEST(0, credit_videos - 1) WHERE id = ?', [$user['id']]);
        }
    }

    public static function checkProjects(array $user, int $have): void
    {
        if ($have >= self::limits($user)['projects']) {
            throw new HttpError(403, 'You have reached the project limit of your plan. Delete an old one, or choose a plan with more room.', ['limit' => 'projects']);
        }
    }

    public static function checkStorage(array $user): void
    {
        if (Engine::dirSize(Engine::userDir((int) $user['id'])) > self::limits($user)['storage']) {
            throw new HttpError(403, 'Your storage is full. Delete an old project to make room, or choose a plan with more.', ['limit' => 'storage']);
        }
    }

    /**
     * Sets tokens aside before an AI call, so two started together cannot both use the last of the allowance.
     * Work that has started may finish: what it used beyond the hold is counted afterwards.
     * @return int hold id, for release()
     */
    public static function hold(array $user, string $action, int $minutes): int
    {
        $id = (int) $user['id'];
        // Without a history for this step, assume a typical script's worth.
        $need = max(2000, (int) (Db::value("SELECT AVG(t) FROM (SELECT SUM(input_tokens + output_tokens) t FROM usage_events WHERE action = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 14 DAY GROUP BY user_id, slug, DATE(created_at)) x", [$action]) ?? 20000));
        $ours = $user['ai_mode'] === 'ours';
        $lock = 'sharkhold' . ($ours ? '' : $id); // our key is shared by everyone, so its cap needs one lock for all
        if (!(int) Db::value('SELECT GET_LOCK(?, 10)', [$lock])) {
            throw new HttpError(409, 'One moment, then try again.');
        }
        try {
            Db::run('DELETE FROM holds WHERE expires_at < UTC_TIMESTAMP()');
            $l = self::limits($user);
            $counts = $l['source'] === ($ours ? 'ours' : 'own'); // their own key on a "with our AI" plan is not ours to limit
            $held = (int) Db::value('SELECT COALESCE(SUM(tokens), 0) FROM holds WHERE user_id = ?', [$id]);
            if ($counts && $l['tokensLeft'] !== null && $l['tokensLeft'] - $held <= 0) {
                throw new HttpError(402, $held && $l['tokensLeft'] > 0
                    ? 'The rest of this month\'s AI use is set aside for the video being made. Try again when it finishes.'
                    : "You have used all the AI writing in your {$l['plan']['name']} plan this month. You get more on " . self::day($l['to']) . '.', ['limit' => 'tokens']);
            }
            if ($ours) {
                Ai::checkOurBudget((int) Db::value("SELECT COALESCE(SUM(h.tokens), 0) FROM holds h JOIN users u ON u.id = h.user_id WHERE u.ai_mode = 'ours'"));
            }
            Db::run('INSERT INTO holds (user_id, tokens, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? MINUTE)', [$id, $need, $minutes]);
            return (int) Db::pdo()->lastInsertId();
        } finally {
            Db::run('SELECT RELEASE_LOCK(?)', [$lock]);
        }
    }

    public static function release(?int $holdId): void
    {
        if ($holdId) {
            Db::run('DELETE FROM holds WHERE id = ?', [$holdId]);
        }
    }

    /** After new use is stored: whatever went past the plan comes out of bought tokens, and 80% / 100% are announced. */
    public static function settleTokens(array $user, int $added): void
    {
        $l = self::limits($user);
        if ($l['tokens'] === null || $added <= 0) {
            return;
        }
        $over = max(0, $l['tokensUsed'] - max($l['tokens'], $l['tokensUsed'] - $added));
        if ($over > 0) {
            Db::run('UPDATE users SET credit_tokens = GREATEST(0, credit_tokens - ?) WHERE id = ?', [$over, $user['id']]);
        }
        $level = $l['tokensUsed'] >= $l['tokens'] ? 100 : ($l['tokensUsed'] >= $l['tokens'] * 0.8 ? 80 : 0);
        $mark = substr($l['from'], 0, 10) . ":$level";
        $last = (string) Db::value('SELECT alerted FROM users WHERE id = ?', [$user['id']]);
        if ($level && Db::value('SELECT notify_usage FROM users WHERE id = ?', [$user['id']]) && $last !== $mark && !(str_starts_with($last, substr($l['from'], 0, 10)) && str_ends_with($last, ':100'))) {
            Db::run('UPDATE users SET alerted = ? WHERE id = ?', [$mark, $user['id']]);
            Mailer::template($user['email'], $level === 100 ? 'usage_full' : 'usage_80', ['name' => $user['name'], 'plan' => $l['plan']['name'], 'date' => self::day($l['to'])]);
        }
    }

    public static function addCredits(int $userId, int $tokens, int $videos, string $reason): void
    {
        Db::run('UPDATE users SET credit_tokens = GREATEST(0, credit_tokens + ?), credit_videos = GREATEST(0, credit_videos + ?) WHERE id = ?', [$tokens, $videos, $userId]);
        Db::run('INSERT INTO credits (user_id, tokens, videos, reason) VALUES (?, ?, ?, ?)', [$userId, $tokens, $videos, mb_substr($reason, 0, 190)]);
    }

    public static function day(string $utc): string
    {
        return gmdate('j F', strtotime($utc . ' UTC'));
    }

    /** For the app: plain numbers, no internals. */
    public static function view(array $user): array
    {
        $l = self::limits($user);
        $s = $l['sub'];
        return [
            'plan' => ['code' => $l['plan']['code'], 'name' => $l['plan']['name'], 'family' => $l['plan']['family'], 'free' => (bool) $l['plan']['is_free']],
            'videos' => ['used' => $l['videosUsed'], 'limit' => $l['videos'], 'extra' => $l['creditVideos'], 'left' => $l['videosLeft']],
            'aiPercent' => $l['tokens'] === null ? null : ($l['tokens'] === 0 ? 100 : (int) min(100, round($l['tokensUsed'] * 100 / $l['tokens']))),
            'aiExtra' => $l['creditTokens'] > 0,
            'resetsAt' => str_replace(' ', 'T', $l['to']) . 'Z',
            'maxSeconds' => $l['maxSeconds'], 'projects' => $l['projects'], 'videoDays' => $l['retentionDays'], 'watermark' => $l['watermark'],
            'subscription' => $s ? [
                'status' => $s['status'], 'period' => $s['period'], 'price' => Money::show((int) $s['amount'], $s['currency']), 'provider' => $s['provider'], 'card' => $s['card'],
                'endsAt' => str_replace(' ', 'T', $s['period_end']) . 'Z', 'cancelAtEnd' => (bool) $s['cancel_at_end'],
                'renews' => !$s['cancel_at_end'] && ($s['provider_ref'] !== null || in_array($s['provider'], ['google', 'apple'], true)),
                'next' => $s['next_plan_id'] ? Db::value('SELECT name FROM plans WHERE id = ?', [$s['next_plan_id']]) : null,
            ] : null,
        ];
    }
}
