<?php
namespace App;

/**
 * The renderer: the existing Node engine, run once per request or job inside the user's own folder.
 * Nothing stays running between requests. Its environment is built from scratch, so database and mail
 * passwords are never visible to it.
 */
final class Engine
{
    public static function userDir(int $userId): string
    {
        return Env::storage("users/$userId");
    }

    public static function env(int $userId, array $extra = []): array
    {
        unset($extra['_source']);
        $env = [
            'PATH' => dirname(Env::get('NODE_BIN', 'node')) . ':/usr/local/bin:/usr/bin:/bin',
            'HOME' => Env::storage('engine-home'),
            'SHARK_SHORTS_STUDIO_HOME' => self::userDir($userId),
            'SHARK_SHORTS_STUDIO_DATA' => Env::get('SHARK_SHORTS_STUDIO_DATA', Env::storage('engine-data')),
            'STUDIO_LLM' => 'mock',
            'STUDIO_TTS' => Env::get('ENGINE_TTS', 'auto'),
            'STUDIO_IMAGE' => Env::get('ENGINE_IMAGE', 'placeholder'),
            // The renderer would otherwise start a Chrome per core of the whole server.
            'STUDIO_RENDER_WORKERS' => Env::get('RENDER_WORKERS', '1'),
            // Accounts are capped on threads: render in two passes and keep Node's own pool small.
            'STUDIO_RENDER_ON_DISK' => Env::get('RENDER_ON_DISK', '1'),
            'UV_THREADPOOL_SIZE' => '2',
            'LANG' => 'C.UTF-8',
            // Renders write large temporary files; point this at a disk with room.
            'TMPDIR' => Env::get('TMPDIR', sys_get_temp_dir()),
        ];
        // Shared cPanel hosts block user namespaces and cap threads (~100): skip the doomed sandboxed Chrome attempt,
        // give slow screenshot-mode renders more headroom, and avoid launching a second pre-render Chrome for look review.
        if (Env::get('HOSTING_PROFILE', 'cpanel') === 'cpanel') {
            $env['HYPERFRAMES_CHROME_SANDBOX'] = '0';
            $env['HYPERFRAMES_NO_TELEMETRY'] = '1';
            $env['CI'] = '1';
            $env['STUDIO_CHROME_SINGLE_PROCESS'] = '1';
            $env['STUDIO_RENDER_STUCK_MS'] = '420000';
            $env['STUDIO_SKIP_LOOK_ON_DISK'] = '1';
            $env['PRODUCER_ENABLE_STREAMING_ENCODE'] = 'false';
            $env['PRODUCER_LOW_MEMORY_MODE'] = 'true';
            $env['PRODUCER_BROWSER_GPU_MODE'] = 'software';
            $env['PRODUCER_PUPPETEER_PROTOCOL_TIMEOUT_MS'] = '180000';
            $env['NODE_OPTIONS'] = '--v8-pool-size=1';
            $env['OMP_NUM_THREADS'] = '1';
            $env['OPENBLAS_NUM_THREADS'] = '1';
            $env['MKL_NUM_THREADS'] = '1';
            $env['NUMEXPR_NUM_THREADS'] = '1';
            $env['TOKIO_WORKER_THREADS'] = '1';
            $env['RAYON_NUM_THREADS'] = '1';
            $env['MALLOC_ARENA_MAX'] = '2';
            // HyperFrames' CHROME_ENV_ALLOWLIST strips these unless explicitly passed through.
            $env['HYPERFRAMES_CHROME_ENV_PASSTHROUGH'] = 'MALLOC_ARENA_MAX,OMP_NUM_THREADS,OPENBLAS_NUM_THREADS,MKL_NUM_THREADS,NUMEXPR_NUM_THREADS,TOKIO_WORKER_THREADS,RAYON_NUM_THREADS';
        }
        // Add-on engine with the extra looks (npm run explainer:setup).
        $env['EXPLAINER_ROOT'] = Env::get('EXPLAINER_ROOT', Env::storage('engine-data') . '/explainer-video');
        if (Env::get('CHROME_PATH') !== '') {
            $env['HYPERFRAMES_BROWSER_PATH'] = Env::get('CHROME_PATH');
        }
        return array_merge($env, $extra);
    }

    /** What the plan adds or limits inside a video. Part of every run, so the engine agrees with itself on what is up to date. */
    public static function planEnv(array $user): array
    {
        $l = Plan::limits($user);
        return ['STUDIO_MAX_SECONDS' => (string) $l['maxSeconds']] + ($l['watermark'] ? ['STUDIO_WATERMARK' => '1'] : []);
    }

    public static function script(string $path): array
    {
        return [...self::pin(), Env::get('NODE_BIN', 'node'), '--v8-pool-size=1', rtrim(Env::get('ENGINE_DIR', dirname(__DIR__, 2)), '/') . "/$path"];
    }

    /**
     * Shared hosting caps how many threads an account may run, while ffmpeg, Node and the voice start them per
     * core of the whole server. Keep each job on a few cores (CPU_CORES, 0 = no limit).
     */
    private static function pin(): array
    {
        $n = Env::int('CPU_CORES', 2);
        $total = preg_match_all('/^processor\b/m', (string) @file_get_contents('/proc/cpuinfo'));
        if ($n < 1 || $total <= $n || !is_executable('/usr/bin/taskset')) {
            return [];
        }
        $first = random_int(0, intdiv($total, $n) - 1) * $n; // spread jobs across the machine
        return ['/usr/bin/taskset', '-c', $first . '-' . ($first + $n - 1)];
    }

    /**
     * One API request to the engine.
     * @return array{status:int, headers:array, body:string} body is the path of a temp file the caller deletes
     */
    public static function call(int $userId, string $method, string $path, string $body = '', string $type = '', array $env = []): array
    {
        $tmp = Env::storage('tmp') . '/' . bin2hex(random_bytes(12));
        file_put_contents("$tmp.in", $body);
        file_put_contents("$tmp.req", json_encode(['method' => $method, 'path' => $path, 'type' => $type, 'in' => "$tmp.in", 'out' => "$tmp.out", 'meta' => "$tmp.meta"]));
        $p = proc_open([...self::script('src/saas/call.ts'), "$tmp.req"], [1 => ['file', "$tmp.log", 'w'], 2 => ['file', "$tmp.log", 'a']], $pipes, self::userDir($userId), self::env($userId, $env));
        $code = is_resource($p) ? proc_close($p) : -1;
        $meta = is_file("$tmp.meta") ? json_decode((string) file_get_contents("$tmp.meta"), true) : null;
        if (!$meta) {
            error_log("engine call failed ($code) $method $path: " . substr((string) @file_get_contents("$tmp.log"), -800));
        }
        foreach (['in', 'req', 'meta', 'log'] as $x) {
            @unlink("$tmp.$x");
        }
        if (!$meta) {
            @unlink("$tmp.out");
            throw new HttpError(502, 'The studio engine could not finish that. Try again.');
        }
        return ['status' => (int) $meta['status'], 'headers' => $meta['headers'], 'body' => "$tmp.out"];
    }

    public static function dirSize(string $dir): int
    {
        $n = 0;
        if (is_dir($dir)) {
            foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS)) as $f) {
                if ($f->isFile() && !$f->isLink()) {
                    $n += $f->getSize();
                }
            }
        }
        return $n;
    }

    public static function remove(string $dir): void
    {
        if (!is_dir($dir) || is_link($dir)) {
            return;
        }
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($it as $f) {
            $f->isDir() && !$f->isLink() ? rmdir($f->getPathname()) : unlink($f->getPathname());
        }
        rmdir($dir);
    }
}
