<?php
namespace App;

/** Run from cron every minute. Takes jobs one at a time until the queue is empty. */
final class Worker
{
    public static function main(): void
    {
        $slot = null;
        for ($i = 0; $i < max(1, Env::int('MAX_PARALLEL_RENDERS', 1)); $i++) {
            $f = fopen(Env::storage() . "/worker-$i.lock", 'c');
            if (flock($f, LOCK_EX | LOCK_NB)) {
                $slot = $f;
                break;
            }
            fclose($f);
        }
        if (!$slot) {
            return; // every render slot is busy
        }
        self::cleanup();
        $until = time() + 55;
        do {
            $job = self::claim();
            if ($job) {
                self::run($job);
            } else {
                sleep(3);
            }
        } while (time() < $until);
    }

    public static function claim(): ?array
    {
        $j = Db::row("SELECT * FROM jobs WHERE state = 'queued' ORDER BY id LIMIT 1");
        if (!$j || Db::run("UPDATE jobs SET state = 'running', started_at = UTC_TIMESTAMP() WHERE id = ? AND state = 'queued'", [$j['id']])->rowCount() !== 1) {
            return null;
        }
        return $j;
    }

    public static function run(array $j): void
    {
        $uid = (int) $j['user_id'];
        $payload = json_decode($j['payload'], true) ?: [];
        $usage = Env::storage('tmp') . "/job-{$j['id']}.usage";
        $lines = [];
        $finish = function (string $state, ?bool $ok, ?string $error) use (&$lines, $j) {
            Db::run('UPDATE jobs SET state = ?, ok = ?, error = ?, log = ?, ended_at = UTC_TIMESTAMP() WHERE id = ?', [$state, $ok === null ? null : (int) $ok, $error, implode("\n", $lines), $j['id']]);
        };
        $user = Db::row('SELECT * FROM users WHERE id = ? AND suspended = 0', [$uid]);
        if (!$user) {
            $finish('error', null, 'Account unavailable');
            return;
        }
        $env = [];
        $source = 'ours';
        try {
            if ($payload['ai'] ?? false) {
                $env = Ai::env($user);
                $source = $env['_source'];
            }
        } catch (HttpError $e) {
            $lines[] = '✗ ' . $e->getMessage();
            $finish('error', null, $e->getMessage());
            return;
        }
        unset($payload['ai']);
        $cmd = [...Engine::script('src/job.ts'), json_encode(['slug' => $j['slug'], 'stage' => $j['stage']] + $payload)];
        if (is_executable('/usr/bin/setsid')) {
            array_unshift($cmd, '/usr/bin/setsid'); // own process group, so Chrome and ffmpeg stop with it
        }
        $p = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, Engine::userDir($uid), Engine::env($uid, $env + ['STUDIO_USAGE_FILE' => $usage]));
        if (!is_resource($p)) {
            $finish('error', null, 'The studio engine could not start.');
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
                    // Users read this log: no server paths, no keys.
                    $lines[] = mb_substr(str_replace(array_values($secrets), '***', strtr($line, $hide)), 0, 500);
                    $lines = array_slice($lines, -400);
                }
            }
            if (!$status['running']) {
                break;
            }
            if (time() !== $saved) {
                $saved = time();
                Db::run('UPDATE jobs SET log = ? WHERE id = ?', [implode("\n", $lines), $j['id']]);
                if (Db::value('SELECT cancel FROM jobs WHERE id = ?', [$j['id']]) !== 0) {
                    $stopped = 'Cancelled by user';
                } elseif (time() > $deadline) {
                    $stopped = 'This took too long and was stopped.';
                }
                if ($stopped) {
                    function_exists('posix_kill') && posix_kill(-$status['pid'], 9);
                    proc_terminate($p, 9);
                    break;
                }
            }
            usleep(200000);
        }
        fclose($pipes[1]);
        proc_close($p);
        Ai::ingest($usage, $uid, $source, $j['stage']);
        $code = $status['exitcode'];
        if ($stopped) {
            $lines[] = "✗ $stopped";
            $finish('error', null, $stopped);
        } elseif ($code === 0 || $code === 2) {
            $finish('done', $code === 0, null);
        } else {
            $errors = array_filter($lines, fn ($l) => str_starts_with($l, '✗'));
            $error = $errors ? trim(mb_substr(end($errors), 1)) : 'The job stopped unexpectedly.';
            $finish('error', null, mb_substr($error, 0, 500));
        }
    }

    public static function cleanup(): void
    {
        Db::run("UPDATE jobs SET state = 'error', error = 'The server restarted while this was being made. Start it again.', ended_at = UTC_TIMESTAMP() WHERE state = 'running' AND started_at < UTC_TIMESTAMP() - INTERVAL ? MINUTE", [Env::int('JOB_TIMEOUT_MINUTES', 20) + 5]);
        Db::run('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
        Db::run('DELETE FROM one_time WHERE expires_at < UTC_TIMESTAMP()');
        Db::run('DELETE FROM rate_limits WHERE window_start < ?', [time() - 86400]);
        foreach (glob(Env::storage('tmp') . '/*') ?: [] as $f) {
            if (filemtime($f) < time() - 86400) {
                @unlink($f);
            }
        }
        // Finished videos are large and can be made again; scripts, voices and pictures are kept.
        $old = time() - Env::int('VIDEO_RETENTION_DAYS', 30) * 86400;
        foreach (glob(Env::storage('users') . '/*/projects/*/out/*.mp4') ?: [] as $f) {
            if (filemtime($f) < $old) {
                @unlink($f);
            }
        }
    }
}
