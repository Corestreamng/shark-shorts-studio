<?php
namespace App;

final class Http
{
    public static function method(): string
    {
        return $_SERVER['REQUEST_METHOD'] ?? 'GET';
    }

    public static function path(): string
    {
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $base = rtrim((string) parse_url(Env::get('APP_URL'), PHP_URL_PATH), '/');
        if ($base !== '' && str_starts_with($path, $base . '/')) {
            $path = substr($path, strlen($base));
        }
        return $path;
    }

    public static function body(int $limit = 2_097_152): string
    {
        if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $limit) {
            throw new HttpError(413, 'That file is too large.');
        }
        $b = file_get_contents('php://input', false, null, 0, $limit + 1);
        if (strlen($b) > $limit) {
            throw new HttpError(413, 'That file is too large.');
        }
        return $b;
    }

    /** JSON object body, or the form fields of an HTML form post. */
    public static function input(): array
    {
        if (str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
            $j = json_decode(self::body(), true);
            if (!is_array($j)) {
                throw new HttpError(400, 'Invalid JSON');
            }
            return $j;
        }
        return $_POST;
    }

    public static function str(array $in, string $key, int $max = 190): string
    {
        $v = $in[$key] ?? '';
        return is_string($v) ? mb_substr(trim($v), 0, $max) : '';
    }

    public static function json(mixed $data, int $status = 200): void
    {
        http_response_code($status);
        header('Content-Type: application/json');
        header('Cache-Control: no-store');
        echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    }

    public static function page(string $title, string $body, int $status = 200): void
    {
        Site::simple($title, $body, $status);
    }

    public static function e(mixed $s): string
    {
        return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    /** A call to another service. @return array{0:int, 1:?array} status (0 = unreachable) and decoded JSON */
    public static function call(string $method, string $url, array $headers = [], array|object|null $body = null, int $timeout = 30): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 10]);
        if ($body !== null) {
            $headers[] = 'Content-Type: application/json';
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_SLASHES));
        }
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
        $res = curl_exec($ch);
        return [(int) curl_getinfo($ch, CURLINFO_HTTP_CODE), is_string($res) ? json_decode($res, true) : null];
    }

    public static function ip(): string
    {
        return $_SERVER['REMOTE_ADDR'] ?? 'cli';
    }

    public static function rateLimit(string $bucket, int $max, int $seconds): void
    {
        $k = hash('sha256', $bucket);
        $now = time();
        Db::run(
            'INSERT INTO rate_limits (k, window_start, hits) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE '
            . 'hits = IF(window_start <= ?, 1, hits + 1), window_start = IF(window_start <= ?, ?, window_start)',
            [$k, $now, $now - $seconds, $now - $seconds, $now]
        );
        if ((int) Db::value('SELECT hits FROM rate_limits WHERE k = ?', [$k]) > $max) {
            throw new HttpError(429, 'Too many tries. Wait a few minutes and try again.');
        }
    }
}
