<?php
namespace App;

/**
 * Run from cron every minute. Looks after the service (renewals, clean-up, backups), then makes videos one at a time
 * until the queue is empty. With RENDER_MODE=remote the videos are made by renderers elsewhere (see Remote).
 */
final class Worker
{
    public static function main(): void
    {
        self::tasks();
        // Its own lock: a long download holds up neither the other chores nor the videos.
        if (!self::paused() && ($download = self::lock('voices'))) {
            try {
                Voices::runTask();
            } catch (\Throwable $e) {
                error_log('voice download: ' . $e);
            }
            fclose($download);
        }
        if (Env::get('RENDER_MODE', 'local') !== 'local') {
            return;
        }
        $slot = null;
        for ($i = 0; $i < max(1, Env::int('MAX_PARALLEL_RENDERS', 1)); $i++) {
            if ($slot = self::lock("worker-$i")) {
                break;
            }
        }
        if (!$slot) {
            return; // every render slot is busy
        }
        $until = time() + 50;
        do {
            $job = self::paused() ? null : self::claim();
            if ($job) {
                self::run($job);
            } else {
                sleep(3);
            }
        } while (time() < $until);
    }

    /** @return resource|null */
    private static function lock(string $name)
    {
        $f = fopen(Env::storage() . "/$name.lock", 'c');
        if (flock($f, LOCK_EX | LOCK_NB)) {
            return $f;
        }
        fclose($f);
        return null;
    }

    /** saas/update.sh creates this file while it works: running jobs finish, new ones wait. */
    public static function paused(): bool
    {
        clearstatcache();
        return is_file(Env::storage() . '/maintenance');
    }

    private static function tasks(): void
    {
        $lock = self::lock('tasks');
        if (!$lock || self::paused()) {
            return;
        }
        Settings::set('worker_seen', gmdate('Y-m-d H:i:s'));
        foreach ([self::cleanup(...), Billing::tick(...), Watch::queue(...), Backup::nightly(...)] as $task) {
            try {
                $task();
            } catch (\Throwable $e) {
                error_log('task: ' . $e);
            }
        }
    }

    /** The next job for a local run or a renderer elsewhere. Two workers can never get the same one. */
    public static function claim(string $worker = 'local'): ?array
    {
        for ($try = 0; $try < 5; $try++) {
            $j = Db::row("SELECT * FROM jobs WHERE state = 'queued' ORDER BY " . Jobs::ORDER . ' LIMIT 1');
            if (!$j) {
                return null;
            }
            if (Db::run("UPDATE jobs SET state = 'running', worker = ?, started_at = UTC_TIMESTAMP(), heartbeat_at = UTC_TIMESTAMP() WHERE id = ? AND state = 'queued'", [$worker, $j['id']])->rowCount() === 1) {
                return $j;
            }
        }
        return null;
    }

    /**
     * Checks again what may have changed while the job waited (suspended, plan ended, key removed).
     * @return ?array{user: array, payload: array, env: array, source: string} null when it cannot run; it is then already marked failed
     */
    public static function prepare(array $j): ?array
    {
        $payload = json_decode($j['payload'], true) ?: [];
        $user = Db::row("SELECT * FROM users WHERE id = ? AND suspended = 0 AND approval = 'approved'", [$j['user_id']]);
        try {
            if (!$user) {
                throw new HttpError(403, 'Account unavailable');
            }
            $env = ($payload['ai'] ?? false) ? Ai::env($user, $j['ai']) : [];
            if (in_array($j['stage'], Jobs::MAKES_VIDEO, true)) {
                Plan::checkVideo($user, $j['slug']);
            }
        } catch (HttpError $e) {
            self::finish($j, ['✗ ' . $e->getMessage()], 'error', null, $e->getMessage());
            self::tell($j, false, $e->getMessage());
            return null;
        }
        $source = $env['_source'] ?? 'ours';
        unset($payload['ai']);
        return ['user' => $user, 'payload' => $payload, 'env' => $env + Engine::planEnv($user), 'source' => $source];
    }

    private static function finish(array $j, array $lines, string $state, ?bool $ok, ?string $error): void
    {
        Db::run('UPDATE jobs SET state = ?, ok = ?, error = ?, log = ?, worker_token = NULL, ai = NULL, ended_at = UTC_TIMESTAMP() WHERE id = ?', [$state, $ok === null ? null : (int) $ok, $error, implode("\n", $lines), $j['id']]);
        Plan::release($j['hold_id'] === null ? null : (int) $j['hold_id']);
    }

    /** An email when a video is ready or could not be made, so nobody has to sit and watch. */
    private static function tell(array $j, bool $ready, string $why = ''): void
    {
        if (!in_array($j['stage'], Jobs::MAKES_VIDEO, true)) {
            return;
        }
        $u = Db::row('SELECT * FROM users WHERE id = ? AND notify_video = 1', [$j['user_id']]);
        if ($u) {
            $brief = json_decode((string) @file_get_contents(Engine::userDir((int) $u['id']) . "/projects/{$j['slug']}/brief.json"), true);
            Mailer::template($u['email'], $ready ? 'video_ready' : 'video_failed', ['name' => $u['name'], 'video' => mb_substr((string) ($brief['topic'] ?? 'your video'), 0, 80), 'why' => $why]);
        }
    }

    /** When the video file last changed, to tell a new video from "already up to date". */
    public static function videoTime(array $j): int
    {
        clearstatcache();
        return (int) @filemtime(Engine::userDir((int) $j['user_id']) . "/projects/{$j['slug']}/out/{$j['slug']}.mp4");
    }

    /**
     * After the engine stopped, wherever it ran. Work that failed on our side is recorded but not charged,
     * up to 5 times a day per customer (so failing on purpose is not a way to get free AI).
     */
    public static function complete(array $j, array $user, string $source, array $lines, int $code, ?string $stopped, ?string $usageFile, int $videoBefore): void
    {
        $failed = !$stopped && $code !== 0 && $code !== 2;
        $charged = !$failed || (int) Db::value('SELECT COUNT(DISTINCT job_id) FROM usage_events WHERE user_id = ? AND charged = 0 AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY', [$user['id']]) >= 5;
        if ($usageFile !== null) {
            Ai::ingest($usageFile, $user, $source, $j['stage'], $j['slug'], (int) $j['id'], $charged);
        } else {
            // A renderer elsewhere: each call was recorded as it passed through us.
            if (!$charged) {
                Db::run('UPDATE usage_events SET charged = 0 WHERE job_id = ?', [$j['id']]);
            }
            Plan::settleTokens($user, (int) Db::value('SELECT COALESCE(SUM(input_tokens + output_tokens), 0) FROM usage_events WHERE job_id = ? AND charged = 1', [$j['id']]));
        }
        if ($stopped) {
            self::finish($j, [...$lines, "✗ $stopped"], 'error', null, $stopped);
            if ($stopped !== 'Cancelled by user') {
                self::tell($j, false, $stopped);
            }
        } elseif (!$failed) {
            $made = in_array($j['stage'], Jobs::MAKES_VIDEO, true) && self::videoTime($j) > $videoBefore;
            if ($made) {
                Plan::countVideo($user, $j['slug']);
            }
            self::finish($j, $lines, 'done', $code === 0, null);
            if ($made) {
                self::tell($j, true);
            }
            if ($source === 'own' && $j['ai'] !== null) {
                Ai::keyState((int) $user['id'], null);
            }
        } else {
            $errors = array_filter($lines, fn ($l) => str_starts_with($l, '✗'));
            $raw = $errors ? trim(mb_substr(end($errors), 1)) : '';
            $plain = Jobs::explain($raw, $source === 'ours');
            self::finish($j, $lines, 'error', null, mb_substr($plain, 0, 500));
            self::tell($j, false, $plain);
            // Their own AI refused the key or has no credit: say so on every screen until it is fixed.
            if ($source === 'own' && str_starts_with($plain, 'Your AI account')) {
                Ai::keyState((int) $user['id'], $plain);
            }
            if ($plain !== $raw) {
                error_log("job {$j['id']} {$j['stage']} exit $code: " . ($raw ?: end($lines) ?: 'no output'));
            }
        }
    }

    /** Customers read this log: no server paths, no keys. */
    public static function clean(string $line, array $hide, array $secrets): string
    {
        return mb_substr(str_replace(array_values($secrets), '***', strtr($line, $hide)), 0, 500);
    }

    /** Stale Chrome profile locks in engine-home hang Network.enable on shared hosting; sweep before and after every job. */
    private static function cleanChromeProfile(): void
    {
        $home = Env::storage('engine-home');
        foreach ([...(glob("$home/.config/google-chrome*") ?: []), ...(glob("$home/.cache/google-chrome*") ?: [])] as $d) {
            is_dir($d) ? Engine::remove($d) : @unlink($d);
        }
        foreach (glob("$home/.config/*/Singleton*") ?: [] as $f) {
            @unlink($f);
        }
    }

    public static function run(array $j): void
    {
        $uid = (int) $j['user_id'];
        $ready = self::prepare($j);
        if (!$ready) {
            return;
        }
        self::cleanChromeProfile();
        ['user' => $user, 'payload' => $payload, 'env' => $env, 'source' => $source] = $ready;
        $videoBefore = self::videoTime($j);
        $usage = Env::storage('tmp') . "/job-{$j['id']}.usage";
        $lines = [];
        $cmd = [...Engine::script('src/job.ts'), json_encode(['slug' => $j['slug'], 'stage' => $j['stage']] + $payload)];
        $ownGroup = is_executable('/usr/bin/setsid');
        if ($ownGroup) {
            array_unshift($cmd, '/usr/bin/setsid'); // own process group, so Chrome and ffmpeg stop with it
        }
        $p = proc_open($cmd, [0 => ['file', '/dev/null', 'r'], 1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, Engine::userDir($uid), Engine::env($uid, $env + ['STUDIO_USAGE_FILE' => $usage]));
        if (!is_resource($p)) {
            self::finish($j, $lines, 'error', null, 'The video maker could not start. We have been told about it. Try again a little later.');
            Mailer::alert('The engine could not start', "Job {$j['id']}. Check NODE_BIN in .env and the account's process limits.");
            return;
        }
        stream_set_blocking($pipes[1], false);
        $deadline = time() + Env::int('JOB_TIMEOUT_MINUTES', 20) * 60;
        $buffer = '';
        $stopped = null;
        $saved = 0;
        $hide = [Engine::userDir($uid) . '/' => '', rtrim(Env::get('ENGINE_DIR', dirname(__DIR__, 2)), '/') . '/' => ''];
        $secrets = array_filter(array_diff_key($env, ['STUDIO_LLM' => 1, '_source' => 1]), fn ($v) => strlen($v) > 12);
        while (true) {
            $status = proc_get_status($p);
            $buffer .= (string) stream_get_contents($pipes[1]);
            while (($nl = strpos($buffer, "\n")) !== false) {
                $line = trim(substr($buffer, 0, $nl));
                $buffer = substr($buffer, $nl + 1);
                if ($line !== '') {
                    $lines[] = self::clean($line, $hide, $secrets);
                    $lines = array_slice($lines, -400);
                }
            }
            if (!$status['running']) {
                break;
            }
            if (time() !== $saved) {
                $saved = time();
                Db::run('UPDATE jobs SET log = ?, heartbeat_at = UTC_TIMESTAMP() WHERE id = ?', [implode("\n", $lines), $j['id']]);
                if (Db::value('SELECT cancel FROM jobs WHERE id = ?', [$j['id']]) !== 0) {
                    $stopped = 'Cancelled by user';
                } elseif (time() > $deadline) {
                    $stopped = 'This took too long and was stopped.';
                }
                if ($stopped) {
                    if ($ownGroup && function_exists('posix_kill') && $status['pid'] > 0) {
                        posix_kill(-$status['pid'], 9);
                    }
                    proc_terminate($p, 9);
                    break;
                }
            }
            usleep(200000);
        }
        // Sweep any orphan Chrome/ffmpeg left in this job's process group even after normal exit or crash.
        if ($ownGroup && function_exists('posix_kill') && !empty($status['pid']) && $status['pid'] > 0) {
            posix_kill(-$status['pid'], 9);
        }
        self::cleanChromeProfile();
        fclose($pipes[1]);
        proc_close($p);
        self::complete($j, $user, $source, $lines, (int) $status['exitcode'], $stopped, $usage, $videoBefore);
    }

    public static function cleanup(): void
    {
        // Every worker reports at least every few seconds; ten silent minutes mean it is gone.
        foreach (Db::all("SELECT * FROM jobs WHERE state = 'running' AND COALESCE(heartbeat_at, started_at) < UTC_TIMESTAMP() - INTERVAL 10 MINUTE") as $j) {
            self::finish($j, explode("\n", $j['log']), 'error', null, 'The video maker restarted while this was being made. It did not use up any of your plan. Start it again.');
            Db::run('UPDATE usage_events SET charged = 0 WHERE job_id = ?', [$j['id']]);
            self::tell($j, false, 'The video maker restarted while this was being made. It did not use up any of your plan.');
        }
        Db::run('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
        Db::run('DELETE FROM one_time WHERE expires_at < UTC_TIMESTAMP()');
        Db::run('DELETE FROM holds WHERE expires_at < UTC_TIMESTAMP()');
        Db::run('DELETE FROM seen_events WHERE created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY');
        Db::run('DELETE FROM rate_limits WHERE window_start < ?', [time() - 86400]);
        $stage = Env::get('EXPLAINER_ROOT', Env::storage('engine-data') . '/explainer-video') . '/.shark';
        foreach ([...(glob(Env::storage('tmp') . '/*') ?: []), ...(glob("$stage/*") ?: [])] as $f) {
            if (@filemtime($f) < time() - 86400) {
                is_dir($f) ? Engine::remove($f) : @unlink($f);
            }
        }
        // The rest walks every customer's folder; once an hour is enough.
        if ((int) Settings::get('swept_at') > time() - 3600) {
            return;
        }
        Settings::set('swept_at', (string) time());
        // Finished videos are large and can be made again; scripts, voices and pictures are kept.
        foreach (glob(Env::storage('users') . '/*', GLOB_ONLYDIR) ?: [] as $dir) {
            $user = Db::row('SELECT * FROM users WHERE id = ?', [(int) basename($dir)]);
            if (!$user) {
                continue;
            }
            $old = time() - Plan::limits($user)['retentionDays'] * 86400;
            foreach (glob("$dir/projects/*/out/*.mp4") ?: [] as $f) {
                if (filemtime($f) < $old) {
                    @unlink($f);
                }
            }
        }
    }
}
