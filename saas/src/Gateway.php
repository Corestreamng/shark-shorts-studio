<?php
namespace App;

/**
 * The app speaks the same /api as the self-host server. Only the routes listed here reach the engine;
 * everything that touches the server itself (keys, settings, command line, folders, installs) is not listed.
 */
final class Gateway
{
    private const STAGES = ['build', 'draft', 'script', 'review', 'polish', 'compare', 'variants', 'voice', 'visuals', 'stills', 'compose', 'look', 'render', 'qa', 'meta', 'benchmark'];
    private const NO_AI = ['voice', 'stills', 'compose', 'render', 'qa', 'meta', 'benchmark'];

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
            Http::json(['ok' => true, 'saas' => true, 'version' => Watch::version(), 'minApp' => Settings::get('min_app_version'), 'doctor' => self::doctor($user), 'job' => Jobs::latest($uid), 'workspace' => '', 'lan' => null]);
        } elseif ($a === 'catalog' && $b === null && $read) {
            self::forward($user, $method, $path, filter: self::shownLooks(...));
        } elseif ($a === 'styles' && $read && in_array($c, ['poster', 'preview'], true)) {
            self::forward($user, $method, $path);
        } elseif ($a === 'settings' && $b === null && $read) {
            self::forward($user, $method, $path, filter: self::publicSettings(...));
        } elseif ($a === 'settings' && $b === null && $method === 'PUT') {
            // Creative settings stay identical between self-host and hosted. Only server internals
            // (AI/voice/image engines, API keys, folders and filesystem paths) stay blocked here.
            Plan::checkStorage($user);
            self::forward($user, 'PUT', $path, filter: self::publicSettings(...), change: function (array $u, array $in): array {
                $out = array_intersect_key($in, ['newVideo' => 1, 'presenter' => 1, 'styleDefaults' => 1]);
                if (is_array($in['channel'] ?? null)) {
                    // channel.watermark is decided by the customer's plan, never writable here.
                    $ch = array_intersect_key($in['channel'], ['name' => 1, 'handle' => 1, 'niche' => 1]);
                    if ($ch) {
                        $out['channel'] = $ch;
                    }
                }
                if (is_array($in['audio'] ?? null)) {
                    $audio = [];
                    if (is_numeric($in['audio']['targetLufs'] ?? null)) {
                        $audio['targetLufs'] = max(-24.0, min(-9.0, (float) $in['audio']['targetLufs']));
                    }
                    if (is_numeric($in['audio']['musicVolume'] ?? null)) {
                        $audio['musicVolume'] = max(0.0, min(0.5, (float) $in['audio']['musicVolume']));
                    }
                    if ($audio) {
                        $out['audio'] = $audio;
                    }
                }
                if (is_array($in['voice'] ?? null)) {
                    $voice = array_intersect_key($in['voice'], ['pace' => 1, 'kokoroVoice' => 1, 'piperModel' => 1, 'roles' => 1]);
                    // Never accept arbitrary filesystem paths in piperModel on the hosted service.
                    if (isset($voice['piperModel']) && (!is_string($voice['piperModel']) || !preg_match('/^[A-Za-z0-9._-]{0,120}$/', $voice['piperModel']))) {
                        unset($voice['piperModel']);
                    }
                    if (isset($voice['roles']) && is_array($voice['roles'])) {
                        $roles = [];
                        foreach ($voice['roles'] as $role => $cfg) {
                            if (!is_string($role) || !is_array($cfg)) {
                                continue;
                            }
                            $clean = array_intersect_key($cfg, ['kokoroVoice' => 1, 'piperModel' => 1]);
                            if (isset($clean['piperModel']) && (!is_string($clean['piperModel']) || !preg_match('/^[A-Za-z0-9._-]{0,120}$/', $clean['piperModel']))) {
                                unset($clean['piperModel']);
                            }
                            if ($clean) {
                                $roles[$role] = $clean;
                            }
                        }
                        $voice['roles'] = $roles;
                    }
                    if ($voice) {
                        $out['voice'] = $voice;
                    }
                }
                return $out;
            });
        } elseif ($a === 'settings' && $b === 'pace-preview' && $method === 'POST') {
            Http::rateLimit("voice:$uid", 30, 600);
            self::forward($user, $method, $path);
        } elseif ($a === 'settings' && $read && preg_match('/^pace-preview\.(wav|mp3)$/', (string) $b)) {
            self::forward($user, $method, $path);
        } elseif ($a === 'presenters' && ($read || (in_array($method, ['PUT', 'DELETE'], true) && $b !== null && $c === null))) {
            if ($method === 'PUT') {
                Plan::checkStorage($user);
            }
            self::forward($user, $method, $path, 10 << 20);
        } elseif ($a === 'projects' && $b === null) {
            if ($read) {
                // Which videos wait or are being made is known here, not by the engine.
                $ask = $query;
                $ask['making'] = implode(',', array_column(Db::all("SELECT slug FROM jobs WHERE user_id = ? AND state IN ('queued','running')", [$uid]), 'slug'));
                self::forward($user, 'GET', "$route?" . http_build_query($ask), filter: fn (array $list) => isset($list['items']) ? ['items' => self::projectStates($user, $list['items'])] + $list : self::projectStates($user, $list));
            } elseif ($method === 'POST') {
                Plan::checkProjects($user, count(glob(Engine::userDir($uid) . '/projects/*', GLOB_ONLYDIR) ?: []));
                Plan::checkStorage($user);
                self::forward($user, 'POST', $path, clean: ['assetsDir', 'docsDir'], change: self::fitLength(...));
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
            throw new HttpError(404, 'No such video');
        }
        if ($sub === null) {
            if ($method === 'DELETE') {
                if (Db::value("SELECT 1 FROM jobs WHERE user_id = ? AND slug = ? AND state = 'running'", [$uid, $slug])) {
                    throw new HttpError(409, 'This video is being made. Wait for it to finish.');
                }
                Jobs::cancel($uid, $slug);
                self::forward($user, 'DELETE', $path);
                // A later project may reuse this name; it must not inherit this one's job history.
                Db::run('DELETE FROM jobs WHERE user_id = ? AND slug = ?', [$uid, $slug]);
                Db::run('UPDATE renders SET slug = ? WHERE user_id = ? AND slug = ?', ["$slug@" . time(), $uid, $slug]);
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
            Plan::checkStorage($user);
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
            self::forward($user, $method, $path, ai: $sub, slug: $slug);
        } elseif ($read && in_array($sub, ['downloads', 'download', 'checklist', 'outputs', 'srt', 'plan', 'history', 'estimate', 'variants', 'voice-clip', 'frame', 'video', 'silent', 'audio', 'preview'], true)) {
            self::forward($user, 'GET', $path);
        } elseif ($read && ($sub === 'assets' && $d !== null && $d !== 'import' || $sub === 'pictures' && $seg4 === 'prompt')) {
            self::forward($user, 'GET', $path);
        } elseif (self::writable($method, $sub, $d, $seg4)) {
            if (in_array($sub, ['assets', 'reference'], true) && $method === 'PUT') {
                Plan::checkStorage($user);
            }
            if ($sub === 'cast') {
                Http::rateLimit("voice:$uid", 30, 600);
            }
            self::forward($user, $method, $path, in_array($sub, ['assets', 'reference'], true) ? 50 << 20 : 2 << 20, clean: $sub === 'brief' ? ['assetsDir', 'docsDir'] : [], change: $sub === 'brief' ? self::fitLength(...) : null);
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

    /** Adds what only the service knows: until when a finished video is kept. */
    private static function projectStates(array $user, array $list): array
    {
        $days = Plan::limits($user)['retentionDays'];
        $dir = Engine::userDir((int) $user['id']) . '/projects';
        return array_map(function ($p) use ($days, $dir) {
            $slug = (string) ($p['slug'] ?? '');
            $made = preg_match('/^[a-z0-9][a-z0-9-]{0,80}$/', $slug) ? @filemtime("$dir/$slug/out/$slug.mp4") : false;
            return $p + ['keptUntil' => $made ? gmdate('Y-m-d\TH:i:s\Z', $made + $days * 86400) : null];
        }, $list);
    }

    /** A length the plan covers, said before anything is written. */
    private static function fitLength(array $user, array $brief): array
    {
        $max = Plan::limits($user)['maxSeconds'];
        $want = $brief['durationSeconds'] ?? null;
        if (is_numeric($want) && $want > $max) {
            throw new HttpError(402, 'Your plan covers videos up to ' . ($max >= 60 ? rtrim(rtrim(number_format($max / 60, 1), '0'), '.') . ($max === 60 ? ' minute' : ' minutes') : "$max seconds") . '. Choose a shorter length, or a plan with longer videos.', ['limit' => 'length']);
        }
        return $brief;
    }

    /** Send the request to the engine and relay the answer. */
    private static function forward(array $user, string $method, string $path, int $limit = 2097152, ?callable $filter = null, array $clean = [], ?string $ai = null, string $slug = '', ?callable $change = null): void
    {
        $uid = (int) $user['id'];
        $body = in_array($method, ['POST', 'PUT'], true) ? Http::body($limit) : '';
        $type = $_SERVER['CONTENT_TYPE'] ?? '';
        if (($clean || $change) && $body !== '') {
            $j = json_decode($body, true);
            if (!is_array($j)) {
                throw new HttpError(400, 'The app sent something we could not read. Update the app and try again.');
            }
            $j = array_diff_key($j, array_flip($clean));
            $body = json_encode((object) ($change ? $change($user, $j) : $j));
        }
        $env = [];
        $source = 'ours';
        $hold = null;
        if ($ai !== null) {
            $env = Ai::env($user);
            $source = $env['_source'];
            $hold = Plan::hold($user, $ai, 5);
        }
        $usage = Env::storage('tmp') . '/' . bin2hex(random_bytes(12)) . '.usage';
        try {
            $r = Engine::call($uid, $method === 'HEAD' ? 'GET' : $method, $path, $body, $type, $env + Engine::planEnv($user) + ['STUDIO_USAGE_FILE' => $usage]);
        } finally {
            // An edit that failed on our side is recorded, not charged.
            Ai::ingest($usage, $user, $source, $ai ?? 'edit', $slug, charged: isset($r) && $r['status'] < 500);
            Plan::release($hold);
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
        // Looks that need drawn pictures only work once the service has an image AI connected.
        $noImages = in_array(Env::get('ENGINE_IMAGE', 'placeholder'), ['placeholder', 'none', ''], true);
        $c['artStyles'] = array_values(array_filter($c['artStyles'] ?? [], fn ($x) => !in_array($x['id'] ?? '', $hidden, true) && !($noImages && ($x['graphics'] ?? '') === 'images')));
        return $c;
    }

    private static function publicSettings(array $s): array
    {
        if (isset($s['kokoro']['voices'])) {
            $s['kokoro']['voices'] = array_values(array_diff($s['kokoro']['voices'], Voices::hidden()));
        }
        $s['keys'] = new \stdClass();
        $s['llmProviders'] = [];
        $s['piperVoices'] = array_map(fn ($v) => ['name' => $v['name'], 'path' => $v['name']], $s['piperVoices'] ?? []);
        $s['doctor'] = ['checks' => [], 'resolved' => ['llm' => 'ours', 'tts' => $s['config']['providers']['tts'] ?? '']];
        unset($s['config']['dataDir']);
        return $s;
    }
}
