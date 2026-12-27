<?php
namespace App;

/**
 * The narrators and sound packs on this server. The operator installs them and says which ones customers are offered;
 * customers choose among those. Downloads are large, so the cron worker does them, not a web request.
 */
final class Voices
{
    /** What may be installed or removed from the admin area. */
    public const RESOURCES = ['kokoro', 'kokoro-model', 'kokoro-voices', 'piper', 'piper-voices', 'audio-pack'];

    /** @return string[] voices the operator has taken off the list */
    public static function hidden(): array
    {
        return array_values(array_filter(array_map('trim', explode(',', Settings::get('hidden_voices')))));
    }

    /** A request to the engine that is about the server, not about any customer. */
    public static function ask(string $method, string $path, ?array $body = null): array
    {
        if (!is_dir($dir = Engine::userDir(0))) {
            mkdir($dir, 0700, true);
        }
        return Engine::call(0, $method, $path, $body === null ? '' : (string) json_encode($body), 'application/json');
    }

    public static function json(string $path): array
    {
        $r = self::ask('GET', $path);
        $j = json_decode((string) file_get_contents($r['body']), true);
        @unlink($r['body']);
        return $r['status'] === 200 && is_array($j) ? $j : [];
    }

    /** One download or removal at a time, picked up by the worker within a minute. */
    public static function queue(string $action, string $id, string $option = ''): void
    {
        if (!in_array($action, ['install', 'remove'], true) || !in_array($id, self::RESOURCES, true) || !preg_match('/^[A-Za-z0-9_,.-]{0,80}$/', $option)) {
            throw new HttpError(400, 'That cannot be installed or removed.');
        }
        if (self::task() && in_array(self::task()['state'], ['waiting', 'running'], true)) {
            throw new HttpError(409, 'Another download is still going. Wait for it to finish.');
        }
        Settings::set('voice_task', (string) json_encode(['action' => $action, 'id' => $id, 'option' => $option, 'state' => 'waiting', 'at' => time(), 'log' => '']));
    }

    public static function task(): ?array
    {
        $t = json_decode(Settings::get('voice_task'), true);
        // A worker that was stopped half way leaves "running" behind; downloads resume when asked again.
        if (is_array($t) && $t['state'] === 'running' && time() - $t['at'] > 3600) {
            $t['state'] = 'failed';
        }
        return is_array($t) ? $t : null;
    }

    /** Called by the worker. */
    public static function runTask(): void
    {
        $t = self::task();
        if (!$t || $t['state'] !== 'waiting') {
            return;
        }
        $save = fn (array $more) => Settings::set('voice_task', (string) json_encode($more + $t));
        $save(['state' => 'running', 'at' => time()]);
        $cmd = [...Engine::script('src/cli.ts'), 'resources', $t['action'], $t['id']];
        if ($t['option'] !== '') {
            $flag = ['kokoro' => '--variant', 'kokoro-model' => '--variant', 'kokoro-voices' => '--pack', 'piper-voices' => '--key'][$t['id']] ?? null;
            array_push($cmd, ...($flag ? [$flag, $t['option']] : []));
        }
        if (!is_dir($dir = Engine::userDir(0))) {
            mkdir($dir, 0700, true);
        }
        $p = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, $dir, Engine::env(0));
        $out = is_resource($p) ? (string) stream_get_contents($pipes[1]) : 'The engine could not start.';
        $ok = is_resource($p) && proc_close($p) === 0;
        $save(['state' => $ok ? 'done' : 'failed', 'at' => time(), 'log' => mb_substr($out, -600)]);
    }
}
