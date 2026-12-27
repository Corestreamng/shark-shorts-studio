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
        http_response_code($status);
        header('Content-Type: text/html; charset=utf-8');
        header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
        $t = self::e($title);
        echo "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>$t</title><style>"
            . 'body{font:15px/1.5 system-ui,sans-serif;max-width:1000px;margin:0 auto;padding:20px;color:#14232b;background:#f6f9fa}'
            . 'h1{font-size:22px}h2{font-size:17px;margin-top:28px}table{border-collapse:collapse;width:100%;background:#fff}td,th{border:1px solid #dbe5e8;padding:6px 8px;text-align:left;font-size:13px}'
            . 'input,select,textarea{font:inherit;padding:7px;border:1px solid #b8c9ce;border-radius:6px;max-width:100%}textarea{width:100%;min-height:90px}label{display:block;margin:10px 0}'
            . 'button{font:inherit;background:#0d6e7a;color:#fff;border:0;border-radius:6px;padding:7px 14px;cursor:pointer}nav a{margin-right:14px}.wrap{overflow-x:auto}'
            . "</style></head><body><h1>$t</h1>$body</body></html>";
    }

    public static function e(mixed $s): string
    {
        return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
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
