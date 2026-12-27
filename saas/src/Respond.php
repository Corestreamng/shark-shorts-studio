<?php
namespace App;

/** Turns an engine answer into the browser's: server paths removed, files streamed with seeking. */
final class Respond
{
    public static function relay(array $r, string $userDir, ?callable $filter = null): void
    {
        $h = array_change_key_case($r['headers']);
        try {
            if (isset($h['x-studio-file'])) {
                $file = realpath(rawurldecode($h['x-studio-file']));
                $roots = [realpath($userDir), realpath(rtrim(Env::get('ENGINE_DIR', dirname(__DIR__, 2)), '/')), realpath(Env::storage('engine-data')), realpath(Env::get('EXPLAINER_ROOT', Env::storage('engine-data') . '/explainer-video'))];
                $inside = $file && array_filter($roots, fn ($root) => $root && str_starts_with($file, $root . '/'));
                // The engine folder also holds saas/.env: only its media folders may be read.
                $store = realpath(Env::storage());
                $foreign = $inside && str_starts_with($file, $store . '/') && !str_starts_with($file, realpath($userDir) . '/') && !str_starts_with($file, $store . '/engine-data/');
                if (!$inside || $foreign || str_starts_with(basename($file), '.')) {
                    throw new HttpError(404, 'Not found');
                }
                self::file($file, $h['content-type'] ?? 'application/octet-stream', $h['content-disposition'] ?? null);
                return;
            }
            $type = $h['content-type'] ?? 'application/octet-stream';
            http_response_code($r['status']);
            header("Content-Type: $type");
            header('Cache-Control: no-store');
            header('X-Content-Type-Options: nosniff');
            if (isset($h['content-disposition'])) {
                header('Content-Disposition: ' . $h['content-disposition']);
            }
            if (str_starts_with($type, 'image/svg')) {
                header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox");
            }
            if (str_starts_with($type, 'application/json')) {
                $json = json_decode((string) file_get_contents($r['body']));
                $json = self::scrub($json, rtrim($userDir, '/'));
                if ($filter && $r['status'] === 200) {
                    $json = $filter(json_decode((string) json_encode($json), true));
                }
                echo json_encode($json, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            } else {
                header('Content-Length: ' . filesize($r['body']));
                readfile($r['body']);
            }
        } finally {
            @unlink($r['body']);
        }
    }

    private static function scrub(mixed $v, string $userDir): mixed
    {
        if (is_string($v)) {
            $engine = rtrim(Env::get('ENGINE_DIR', dirname(__DIR__, 2)), '/');
            return str_replace([$userDir . '/', $userDir, rtrim(Env::storage(), '/') . '/', $engine . '/'], '', $v);
        }
        if (is_array($v)) {
            return array_map(fn ($x) => self::scrub($x, $userDir), $v);
        }
        if (is_object($v)) {
            foreach (get_object_vars($v) as $k => $x) {
                $v->$k = self::scrub($x, $userDir);
            }
        }
        return $v;
    }

    public static function file(string $file, string $type, ?string $disposition): void
    {
        $size = filesize($file);
        $start = 0;
        $end = $size - 1;
        header("Content-Type: $type");
        header('X-Content-Type-Options: nosniff');
        header('Accept-Ranges: bytes');
        header('Cache-Control: private, max-age=60');
        if ($disposition) {
            header("Content-Disposition: $disposition");
        }
        if (preg_match('/^bytes=(\d*)-(\d*)$/', $_SERVER['HTTP_RANGE'] ?? '', $m) && ($m[1] !== '' || $m[2] !== '')) {
            $start = $m[1] !== '' ? (int) $m[1] : max(0, $size - (int) $m[2]);
            $end = $m[1] !== '' && $m[2] !== '' ? min((int) $m[2], $size - 1) : $size - 1;
            if ($start > $end || $start >= $size) {
                http_response_code(416);
                header("Content-Range: bytes */$size");
                return;
            }
            http_response_code(206);
            header("Content-Range: bytes $start-$end/$size");
        }
        header('Content-Length: ' . ($end - $start + 1));
        if (Http::method() === 'HEAD') {
            return;
        }
        while (ob_get_level()) {
            ob_end_clean();
        }
        $f = fopen($file, 'rb');
        fseek($f, $start);
        for ($left = $end - $start + 1; $left > 0 && !feof($f) && !connection_aborted(); $left -= strlen($chunk)) {
            $chunk = fread($f, min(262144, $left));
            echo $chunk;
            flush();
        }
        fclose($f);
    }
}
