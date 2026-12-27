<?php
namespace App;

/**
 * Renderers on other machines or in other containers. A renderer asks for a job, gets only that project's files,
 * and sends back what changed. It holds no AI key, no database password and needs no internet: AI calls and
 * page look-ups for fact checks go through here, for as long as its job runs.
 *
 * Asking for a job is signed with WORKER_KEY. Everything after that uses a password that dies with the job.
 */
final class Remote
{
    private const MAX_UPLOAD = 1_500_000_000;

    public static function handle(string $method, string $path): void
    {
        if (strlen(Env::get('WORKER_KEY')) < 32) {
            throw new HttpError(404, 'Not found');
        }
        $seg = explode('/', trim($path, '/')); // worker / jobs / id / action
        if ($path === '/worker/claim' && $method === 'POST') {
            self::claim();
            return;
        }
        if ($seg[1] === 'ai' && isset($seg[3])) {
            // The AI client only knows how to send a key, so that is where the job's password travels.
            $token = $_SERVER['HTTP_X_GOOG_API_KEY'] ?? $_SERVER['HTTP_X_API_KEY'] ?? Auth::bearer();
            self::ai(self::job((int) $seg[2], (string) $token), $method, substr($path, strlen("/worker/ai/{$seg[2]}")));
            return;
        }
        if ($seg[1] === 'web' && $method === 'GET') {
            [$id, $token] = array_pad(explode('.', $seg[2] ?? '', 2), 2, '');
            self::job((int) $id, $token);
            self::web(is_string($_GET['url'] ?? null) ? $_GET['url'] : '');
            return;
        }
        if ($seg[1] === 'jobs' && isset($seg[3])) {
            $j = self::job((int) $seg[2], Auth::bearer());
            match ("$method {$seg[3]}") {
                'GET files' => self::send($j),
                'PUT files' => self::receive($j),
                'POST log' => self::log($j),
                'POST finish' => self::finish($j),
                default => throw new HttpError(404, 'Not found'),
            };
            return;
        }
        throw new HttpError(404, 'Not found');
    }

    private static function job(int $id, string $token): array
    {
        $j = Db::row("SELECT * FROM jobs WHERE id = ? AND state = 'running' AND worker_token IS NOT NULL", [$id]);
        if (!$j || !hash_equals($j['worker_token'], hash('sha256', $token))) {
            throw new HttpError(401, 'This job is over.');
        }
        return $j;
    }

    private static function claim(): void
    {
        $body = Http::body(2000);
        [$time, $sig] = array_pad(explode('.', (string) ($_SERVER['HTTP_X_WORKER_SIGNATURE'] ?? ''), 2), 2, '');
        if (abs(time() - (int) $time) > 120 || !hash_equals(hash_hmac('sha256', "$time\nPOST /worker/claim\n$body", Env::get('WORKER_KEY')), $sig)) {
            throw new HttpError(401, 'Bad signature');
        }
        try { // the same request cannot be used twice
            Db::run('INSERT INTO seen_events (id) VALUES (?)', [hash('sha256', $sig)]);
        } catch (\PDOException) {
            throw new HttpError(401, 'Bad signature');
        }
        $in = json_decode($body, true) ?: [];
        $j = Worker::paused() ? null : Worker::claim(substr((string) ($in['name'] ?? 'remote'), 0, 60));
        $ready = $j ? Worker::prepare($j) : null;
        if (!$ready) {
            Http::json(['job' => null]);
            return;
        }
        $token = Crypto::token();
        $video = Worker::videoTime($j);
        Db::run('UPDATE jobs SET worker_token = ?, payload = ? WHERE id = ?', [hash('sha256', $token), json_encode(json_decode($j['payload'], true) + ['_source' => $ready['source'], '_video' => $video]), $j['id']]);
        // Names the engine needs, never the keys themselves.
        $env = array_diff_key($ready['env'], ['_source' => 1]);
        $keyNames = array_column(Ai::PROVIDERS, 'keyEnv');
        Http::json(['job' => [
            'id' => (int) $j['id'], 'token' => $token,
            'command' => ['slug' => $j['slug'], 'stage' => $j['stage']] + $ready['payload'],
            'env' => array_diff_key($env, array_flip($keyNames)) + ['STUDIO_TTS' => Env::get('ENGINE_TTS', 'auto'), 'STUDIO_IMAGE' => Env::get('ENGINE_IMAGE', 'placeholder')],
            'keyNames' => array_values(array_intersect(array_keys($env), $keyNames)),
            'minutes' => Env::int('JOB_TIMEOUT_MINUTES', 20),
        ]]);
    }

    /** The project being worked on and what it needs around it; no other project of the customer goes along. */
    private static function send(array $j): void
    {
        $dir = Engine::userDir((int) $j['user_id']);
        $parts = ["projects/{$j['slug']}"];
        foreach (['presenters', 'config'] as $x) {
            if (is_dir("$dir/$x")) {
                $parts[] = $x;
            }
        }
        header('Content-Type: application/x-tar');
        header('Cache-Control: no-store');
        while (ob_get_level()) {
            ob_end_clean();
        }
        $p = proc_open(['tar', '-cf', '-', '-C', $dir, '--', ...$parts], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
        fpassthru($pipes[1]);
        proc_close($p);
    }

    /** Changed files. The archive comes from a machine that ran AI-written code, so nothing in it is trusted. */
    private static function receive(array $j): void
    {
        $tmp = Env::storage('tmp') . '/in-' . bin2hex(random_bytes(8));
        mkdir($tmp, 0700);
        try {
            $in = fopen('php://input', 'rb');
            $f = fopen("$tmp.tar", 'wb');
            $n = stream_copy_to_stream($in, $f, self::MAX_UPLOAD + 1);
            fclose($f);
            if ($n > self::MAX_UPLOAD) {
                throw new HttpError(413, 'Too large');
            }
            $p = proc_open(['tar', '-xf', "$tmp.tar", '-C', $tmp, '--no-same-owner', '--no-same-permissions', '--no-overwrite-dir'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
            if (proc_close($p) !== 0) {
                throw new HttpError(400, 'Bad archive');
            }
            $home = Engine::userDir((int) $j['user_id']) . "/projects/{$j['slug']}";
            $root = "$tmp/projects/{$j['slug']}";
            if (is_dir($root) && !is_link($root) && !is_link(dirname($root))) {
                self::copyIn($root, $home);
            }
        } finally {
            @unlink("$tmp.tar");
            Engine::remove($tmp);
        }
        foreach (json_decode((string) ($_SERVER['HTTP_X_DELETED'] ?? '[]'), true) ?: [] as $rel) {
            if (is_string($rel) && preg_match('#^[\w][\w./ -]*$#', $rel) && !str_contains($rel, '..') && !is_link("$home/$rel") && is_file("$home/$rel")) {
                unlink("$home/$rel");
            }
        }
        Http::json(['ok' => true]);
    }

    private static function copyIn(string $from, string $to): void
    {
        foreach (new \FilesystemIterator($from, \FilesystemIterator::SKIP_DOTS) as $f) {
            $target = "$to/" . $f->getFilename();
            if ($f->isLink() || is_link($target)) {
                continue;
            }
            if ($f->isDir()) {
                is_dir($target) || mkdir($target, 0700, true);
                self::copyIn($f->getPathname(), $target);
            } elseif ($f->isFile()) {
                copy($f->getPathname(), "$target.part") && rename("$target.part", $target);
            }
        }
    }

    private static function lines(array $in): array
    {
        $lines = array_slice(array_filter($in['lines'] ?? [], 'is_string'), -400);
        return array_map(fn ($l) => Worker::clean(preg_replace('/[\x00-\x08\x0b-\x1f]/', '', $l), [], []), $lines);
    }

    private static function log(array $j): void
    {
        Db::run('UPDATE jobs SET log = ?, heartbeat_at = UTC_TIMESTAMP() WHERE id = ?', [implode("\n", self::lines(Http::input())), $j['id']]);
        Http::json(['cancel' => (int) $j['cancel'] !== 0]);
    }

    private static function finish(array $j): void
    {
        $in = Http::input();
        $payload = json_decode($j['payload'], true);
        $user = Db::row('SELECT * FROM users WHERE id = ?', [$j['user_id']]);
        $stopped = (int) $j['cancel'] !== 0 ? 'Cancelled by user' : (($in['stopped'] ?? '') === 'time' ? 'This took too long and was stopped.' : null);
        if (Ai::testMode()) { // offline tests have no AI calls passing through to count
            $f = Env::storage('tmp') . "/job-{$j['id']}.usage";
            file_put_contents($f, implode("\n", array_filter($in['usage'] ?? [], 'is_string')));
            Ai::ingest($f, $user, $payload['_source'], $j['stage'], $j['slug'], (int) $j['id'], false);
            Db::run('UPDATE usage_events SET charged = 1 WHERE job_id = ?', [$j['id']]);
        }
        Worker::complete($j, $user, $payload['_source'], self::lines($in), (int) ($in['code'] ?? 1), $stopped, null, (int) $payload['_video']);
        Http::json(['ok' => true]);
    }

    /** Passes one AI call on with the real key, and counts it here, where the renderer cannot change the numbers. */
    private static function ai(array $j, string $method, string $path): void
    {
        $payload = json_decode($j['payload'], true);
        $user = Db::row('SELECT * FROM users WHERE id = ?', [$j['user_id']]);
        if ($method !== 'POST' || !($payload['ai'] ?? false) || !$user) {
            throw new HttpError(403, 'This job does not use AI.');
        }
        Http::rateLimit("jobai:{$j['id']}", 400, 86400);
        $env = Ai::env($user, $j['ai']);
        $provider = $env['STUDIO_LLM'];
        $key = $env[Ai::PROVIDERS[$provider]['keyEnv']];
        $model = $env[Ai::PROVIDERS[$provider]['modelEnv']];
        $body = Http::body(40 << 20);
        $ask = json_decode($body, true);
        if (!is_array($ask)) {
            throw new HttpError(400, 'Invalid JSON');
        }
        // Only the calls the engine makes, and only the model this account may use.
        if ($provider === 'gemini' && preg_match('#^/v1beta/models/([\w.-]+):generateContent$#', $path, $m)) {
            if ($m[1] !== $model && !str_contains($m[1], 'image')) {
                throw new HttpError(403, 'Model not allowed');
            }
            $model = $m[1];
            [$url, $headers] = ["https://generativelanguage.googleapis.com$path", ["x-goog-api-key: $key"]];
        } elseif ($provider === 'anthropic' && $path === '/v1/messages') {
            $ask['model'] = $model;
            [$url, $headers] = ['https://api.anthropic.com/v1/messages', ["x-api-key: $key", 'anthropic-version: 2023-06-01']];
        } elseif ($provider === 'openai' && $path === '/v1/chat/completions') {
            $ask['model'] = $model;
            [$url, $headers] = ['https://api.openai.com/v1/chat/completions', ["Authorization: Bearer $key"]];
        } else {
            throw new HttpError(403, 'Not allowed');
        }
        unset($ask['stream']);
        // Decoded as an array, {} would come back as []: keep the engine's own text when nothing was changed.
        $send = $provider === 'gemini' ? $body : json_encode($ask, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        set_time_limit(260);
        $ch = curl_init(Env::get('AI_UPSTREAM') !== '' ? Env::get('AI_UPSTREAM') . parse_url($url, PHP_URL_PATH) : $url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 240, CURLOPT_HTTPHEADER => [...$headers, 'Content-Type: application/json'], CURLOPT_POSTFIELDS => $send]);
        $res = (string) curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE) ?: 504;
        $r = json_decode($res, true) ?: [];
        [$in, $out] = match ($provider) {
            'gemini' => [$r['usageMetadata']['promptTokenCount'] ?? null, isset($r['usageMetadata']) ? ($r['usageMetadata']['candidatesTokenCount'] ?? 0) + ($r['usageMetadata']['thoughtsTokenCount'] ?? 0) : null],
            'anthropic' => [$r['usage']['input_tokens'] ?? null, $r['usage']['output_tokens'] ?? null],
            'openai' => [$r['usage']['prompt_tokens'] ?? null, $r['usage']['completion_tokens'] ?? null],
        };
        Ai::record($user, $env['_source'], $provider, $model, (int) $in, (int) $out, $j['stage'], $j['slug'], (int) $j['id'], true, $in !== null && $out !== null);
        http_response_code($status);
        header('Content-Type: application/json');
        echo str_replace($key, '***', $res);
    }

    /** One public web page, for checking facts. Never an address inside our own network. */
    private static function web(string $url): void
    {
        for ($hop = 0; $hop < 4; $hop++) {
            $u = parse_url($url);
            $host = $u['host'] ?? '';
            if (($u['scheme'] ?? '') !== 'https' || $host === '' || isset($u['port'], $u['user'])) {
                throw new HttpError(400, 'Only public https pages');
            }
            $ip = gethostbyname($host);
            if (isset($u['port']) || !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                throw new HttpError(400, 'Only public https pages');
            }
            $body = '';
            $ch = curl_init($url);
            // Connect to the address that was checked, whatever the name says a moment later.
            curl_setopt_array($ch, [CURLOPT_RESOLVE => ["$host:443:$ip"], CURLOPT_TIMEOUT => 8, CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; fact-check)', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
                CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$body) {
                    $body .= $chunk;
                    return strlen($body) > 3_000_000 ? 0 : strlen($chunk);
                }]);
            curl_exec($ch);
            $next = curl_getinfo($ch, CURLINFO_REDIRECT_URL);
            if ($next) {
                $url = $next;
                continue;
            }
            http_response_code(curl_getinfo($ch, CURLINFO_HTTP_CODE) ?: 502);
            header('Content-Type: text/plain; charset=utf-8');
            echo $body;
            return;
        }
        throw new HttpError(400, 'Too many redirects');
    }
}
