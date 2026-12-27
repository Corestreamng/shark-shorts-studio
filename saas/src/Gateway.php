<?php
namespace App;

/**
 * The app speaks the same /api as the self-host server. Only the routes listed here reach the engine;
 * everything that touches the server itself (keys, settings, command line, folders, installs) is not listed.
 */
final class Gateway
{
    private const STAGES = ['build', 'draft', 'script', 'review', 'polish', 'compare', 'variants', 'voice', 'visuals', 'compose', 'look', 'render', 'qa', 'meta', 'benchmark'];
    private const NO_AI = ['voice', 'compose', 'render', 'qa', 'meta', 'benchmark'];

    public static function handle(array $user, string $method, array $seg): void
    {
        $uid = (int) $user['id'];
        $a = $seg[0] ?? '';
        $b = $seg[1] ?? null;
        $c = $seg[2] ?? null;
        $d = $seg[3] ?? null;
        $route = '/api/' . implode('/', $seg);
        $query = $_GET;
        unset($query['u'], $query['s']);
        $path = $route . ($query ? '?' . http_build_query($query) : '');
        $read = $method === 'GET' || $method === 'HEAD';
        if (!$read) {
            Http::rateLimit("write:$uid", 240, 60);
        }

        if ($a === 'health' && $read) {
            Http::json(['ok' => true, 'saas' => true, 'doctor' => self::doctor($user), 'job' => Jobs::latest($uid), 'workspace' => '', 'lan' => null]);
        } elseif ($a === 'catalog' && $b === null && $read) {
            self::forward($user, $method, $path, filter: self::shownLooks(...));
        } elseif ($a === 'styles' && $read && in_array($c, ['poster', 'preview'], true)) {
            self::forward($user, $method, $path);
        } elseif ($a === 'settings' && $b === null && $read) {
            self::forward($user, $method, $path, filter: self::publicSettings(...));
        } elseif ($a === 'settings' && $b === 'pace-preview' && $method === 'POST') {
            Http::rateLimit("voice:$uid", 30, 600);
            self::forward($user, $method, $path);
        } elseif ($a === 'settings' && $read && preg_match('/^pace-preview\.(wav|mp3)$/', (string) $b)) {
            self::forward($user, $method, $path);
        } elseif ($a === 'presenters' && ($read || (in_array($method, ['PUT', 'DELETE'], true) && $b !== null && $c === null))) {
            if ($method === 'PUT') {
                self::checkStorage($uid);
            }
            self::forward($user, $method, $path, 10 << 20);
        } elseif ($a === 'projects' && $b === null) {
            if ($read) {
                self::forward($user, 'GET', $path);
            } elseif ($method === 'POST') {
                if (count(glob(Engine::userDir($uid) . '/projects/*', GLOB_ONLYDIR) ?: []) >= Env::int('MAX_PROJECTS_PER_USER', 20)) {
                    throw new HttpError(403, 'You have reached the project limit. Delete an old video to make a new one.');
                }
                self::checkStorage($uid);
                self::forward($user, 'POST', $path, clean: ['assetsDir', 'docsDir']);
            } else {
                self::notFound();
            }
        } elseif ($a === 'projects' && preg_match('/^[a-z0-9][a-z0-9-]{0,80}$/', (string) $b)) {
            self::project($user, $method, $b, $c, $d, $seg, $path, $read);
        } else {
            self::notFound();
        }
    }

    private static function project(array $user, string $method, string $slug, ?string $sub, ?string $d, array $seg, string $path, bool $read): void
    {
        $uid = (int) $user['id'];
        if (!is_file(Engine::userDir($uid) . "/projects/$slug/brief.json")) {
            throw new HttpError(404, 'No such project');
        }
        if ($sub === null) {
            if ($method === 'DELETE') {
                if (Db::value("SELECT 1 FROM jobs WHERE user_id = ? AND slug = ? AND state = 'running'", [$uid, $slug])) {
                    throw new HttpError(409, 'A job is running on this project.');
                }
                Jobs::cancel($uid, $slug);
                self::forward($user, 'DELETE', $path);
                // A later project may reuse this name; it must not inherit this one's job history.
                Db::run('DELETE FROM jobs WHERE user_id = ? AND slug = ?', [$uid, $slug]);
            } elseif ($read) {
                self::forward($user, 'GET', $path);
            } else {
                self::notFound();
            }
            return;
        }
        $seg4 = $seg[4] ?? null;
        if ($sub === 'job') {
            if ($method === 'DELETE') {
                Jobs::cancel($uid, $slug);
            }
            Http::json(Jobs::latest($uid, $slug));
        } elseif ($sub === 'run' && $method === 'POST') {
            $in = Http::input();
            $stage = Http::str($in, 'stage', 20) ?: 'build';
            if (!in_array($stage, self::STAGES, true)) {
                self::notFound();
            }
            self::checkStorage($uid);
            $quality = in_array($in['quality'] ?? null, ['draft', 'looks', 'delivery'], true) ? $in['quality'] : null;
            $num = fn (string $k) => isset($in[$k]) && is_numeric($in[$k]) ? max(1, min(9, (int) $in[$k])) : null;
            Http::json(Jobs::enqueue($user, $slug, $stage, array_filter([
                'force' => !empty($in['force']), 'quality' => $quality, 'n' => $num('n'), 'a' => $num('a'), 'b' => $num('b'), 'ai' => !in_array($stage, self::NO_AI, true),
            ], fn ($v) => $v !== null)), 202);
        } elseif ($sub === 'preview' && $method === 'POST') {
            $in = Http::input();
            $peek = Engine::call($uid, 'POST', $path, json_encode(['peek' => true] + $in), 'application/json');
            $hit = json_decode((string) file_get_contents($peek['body']), true);
            @unlink($peek['body']);
            if ($peek['status'] !== 200) {
                throw new HttpError($peek['status'], $hit['error'] ?? 'That preview cannot be made.');
            }
            if (($hit['state'] ?? '') === 'done' || !empty($in['peek'])) {
                Http::json($hit);
                return;
            }
            $opts = array_intersect_key($in, array_flip(['kind', 'style', 'styleOptions', 'scenes']));
            Http::json(Jobs::enqueue($user, $slug, 'preview', ['preview' => $opts, 'ai' => false]), 202);
        } elseif ($sub === 'pictures' && $seg4 === 'redraw' && $method === 'POST') {
            if (!preg_match('/^[A-Za-z0-9_-]{1,32}$/', (string) $d)) {
                self::notFound();
            }
            $in = Http::input();
            Http::json(Jobs::enqueue($user, $slug, 'redraw', ['id' => $d, 'params' => ['instruction' => Http::str($in, 'instruction', 600), 'fresh' => !empty($in['fresh'])], 'ai' => true]), 202);
        } elseif (in_array($sub, ['revise', 'direct', 'fixes'], true) && $method === 'POST') {
            Http::rateLimit("ai:$uid", 30, 600);
            self::forward($user, $method, $path, ai: $sub);
        } elseif ($read && in_array($sub, ['downloads', 'download', 'checklist', 'outputs', 'srt', 'plan', 'history', 'estimate', 'variants', 'voice-clip', 'frame', 'video', 'silent', 'audio', 'preview'], true)) {
            self::forward($user, 'GET', $path);
        } elseif ($read && ($sub === 'assets' && $d !== null && $d !== 'import' || $sub === 'pictures' && $seg4 === 'prompt')) {
            self::forward($user, 'GET', $path);
        } elseif (self::writable($method, $sub, $d, $seg4)) {
            if (in_array($sub, ['assets', 'reference'], true) && $method === 'PUT') {
                self::checkStorage($uid);
            }
            if ($sub === 'cast') {
                Http::rateLimit("voice:$uid", 30, 600);
            }
            self::forward($user, $method, $path, in_array($sub, ['assets', 'reference'], true) ? 50 << 20 : 2 << 20, clean: $sub === 'brief' ? ['assetsDir', 'docsDir'] : []);
        } else {
            self::notFound();
        }
    }

    private static function writable(string $method, string $sub, ?string $d, ?string $e): bool
    {
        return match ($sub) {
            'script', 'brief', 'presenter', 'posted', 'publish-kit' => $method === 'PUT',
            'publish' => $method === 'PUT' && $d === 'checklist',
            'history' => $method === 'POST' && $e === 'restore',
            'variants' => $method === 'POST' && $e === 'apply',
            'reference' => $method === 'PUT' || $method === 'DELETE',
            'cast' => $method === 'POST' && $d === 'preview',
            'assets' => $d !== null && $d !== 'import' && ($method === 'PUT' || $method === 'DELETE'),
            'pictures' => ($e === 'notes' && in_array($method, ['POST', 'PUT', 'DELETE'], true)) || ($e === 'undo' && $method === 'POST'),
            default => false,
        };
    }

    private static function notFound(): never
    {
        throw new HttpError(404, 'Not available');
    }

    private static function checkStorage(int $uid): void
    {
        if (Engine::dirSize(Engine::userDir($uid)) > Env::int('STORAGE_QUOTA_MB', 500) * 1048576) {
            throw new HttpError(403, 'Your storage is full. Delete an old video to make room.');
        }
    }

    /** Send the request to the engine and relay the answer. */
    private static function forward(array $user, string $method, string $path, int $limit = 2097152, ?callable $filter = null, array $clean = [], ?string $ai = null): void
    {
        $uid = (int) $user['id'];
        $body = in_array($method, ['POST', 'PUT'], true) ? Http::body($limit) : '';
        $type = $_SERVER['CONTENT_TYPE'] ?? '';
        if ($clean && $body !== '') {
            $j = json_decode($body, true);
            if (!is_array($j)) {
                throw new HttpError(400, 'Invalid JSON');
            }
            $body = json_encode((object) array_diff_key($j, array_flip($clean)));
        }
        $env = [];
        $source = 'ours';
        if ($ai !== null) {
            $env = Ai::env($user);
            $source = $env['_source'];
        }
        $usage = Env::storage('tmp') . '/' . bin2hex(random_bytes(12)) . '.usage';
        try {
            $r = Engine::call($uid, $method === 'HEAD' ? 'GET' : $method, $path, $body, $type, $env + ['STUDIO_USAGE_FILE' => $usage]);
        } finally {
            Ai::ingest($usage, $uid, $source, $ai ?? 'edit');
        }
        Respond::relay($r, Engine::userDir($uid), $filter);
    }

    private static function doctor(array $user): array
    {
        // Setup checks are the operator's business; users only need to know what will speak and write.
        return ['checks' => [], 'resolved' => ['llm' => $user['ai_mode'] === 'own' ? $user['ai_provider'] : 'ours', 'tts' => Env::get('ENGINE_TTS', 'auto')]];
    }

    /** The catalogue without the looks the admin has hidden. */
    private static function shownLooks(array $c): array
    {
        $hidden = array_filter(array_map('trim', explode(',', Settings::get('hidden_looks'))));
        $c['artStyles'] = array_values(array_filter($c['artStyles'] ?? [], fn ($x) => !in_array($x['id'] ?? '', $hidden, true)));
        return $c;
    }

    private static function publicSettings(array $s): array
    {
        $s['keys'] = new \stdClass();
        $s['llmProviders'] = [];
        $s['piperVoices'] = array_map(fn ($v) => ['name' => $v['name'], 'path' => $v['name']], $s['piperVoices'] ?? []);
        $s['doctor'] = ['checks' => [], 'resolved' => ['llm' => 'ours', 'tts' => $s['config']['providers']['tts'] ?? '']];
        unset($s['config']['dataDir']);
        return $s;
    }
}
