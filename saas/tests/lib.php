<?php
// Small helpers shared by the tests.
$fails = 0;
function check(bool $ok, string $what, mixed $got = null): void
{
    global $fails;
    echo ($ok ? '  ok    ' : '  FAIL  ') . $what . ($ok || $got === null ? '' : '  -> ' . substr(json_encode($got), 0, 400)) . "\n";
    $fails += $ok ? 0 : 1;
}

function req(string $method, string $path, ?array $json = null, ?string $token = null, array $headers = [], ?array $form = null): array
{
    global $base;
    $ch = curl_init($base . $path);
    if ($token) {
        $headers[] = "Authorization: Bearer $token";
    }
    if ($json !== null) {
        $headers[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode((object) $json));
    }
    if ($form !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($form));
    }
    $h = [];
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => 120,
        CURLOPT_HEADERFUNCTION => function ($c, $line) use (&$h) {
            [$k, $v] = array_pad(explode(':', $line, 2), 2, '');
            $h[strtolower($k)] = trim($v);
            return strlen($line);
        }]);
    $body = (string) curl_exec($ch);
    return ['status' => curl_getinfo($ch, CURLINFO_HTTP_CODE), 'body' => $body, 'json' => json_decode($body, true), 'headers' => $h];
}

function mail_link(string $email, string $kind): string
{
    global $env;
    $log = file_get_contents("{$env['STORAGE_PATH']}/mail.log");
    $part = substr($log, strrpos($log, "To: $email"));
    preg_match("#/auth/$kind\?token=([A-Za-z0-9_-]+)#", $part, $m);
    return $m[1] ?? '';
}

function signup(string $email): array
{
    req('POST', '/auth/register', ['email' => $email, 'name' => 'T', 'password' => 'correct horse battery']);
    req('POST', '/auth/verify', form: ['token' => mail_link($email, 'verify')]);
    return req('POST', '/auth/login', ['email' => $email, 'password' => 'correct horse battery'])['json'];
}

function work(): void
{
    global $root;
    // One claim-and-run pass, without the worker's one-minute loop.
    exec(PHP_BINARY . ' -r ' . escapeshellarg("require '$root/vendor/autoload.php'; App\\Env::load('$root'); while (\$j = App\\Worker::claim()) App\\Worker::run(\$j);") . ' 2>&1', $out);
    if ($out) {
        echo implode("\n", $out), "\n";
    }
}

function wait_for(int $port): void
{
    for ($i = 0; $i < 100 && !($s = @fsockopen('127.0.0.1', $port)); $i++) {
        usleep(100000);
    }
}

/** Stops everything started here even when a test dies half way. */
function serve(array $cmd, string $log, array $env = []): void
{
    $p = proc_open($cmd, [1 => ['file', $log, 'a'], 2 => ['file', $log, 'a']], $pipes, null, $env + getenv());
    register_shutdown_function(fn () => proc_terminate($p));
}

function fake(string $path, array $in = []): array
{
    global $fakePort;
    return json_decode(file_get_contents("http://127.0.0.1:$fakePort$path", false, stream_context_create(['http' => ['method' => 'POST', 'header' => 'Content-Type: application/json', 'content' => json_encode((object) $in)]])), true);
}

function php(string $code): string
{
    global $root;
    exec(PHP_BINARY . ' -r ' . escapeshellarg("require '$root/vendor/autoload.php'; App\\Env::load('$root'); $code") . ' 2>&1', $out);
    return implode("\n", $out);
}

function mails(string $to, string $has): bool
{
    global $env;
    foreach (explode("---\n", (string) file_get_contents("{$env['STORAGE_PATH']}/mail.log")) as $m) {
        if (str_starts_with($m, "To: $to\n") && str_contains($m, $has)) {
            return true;
        }
    }
    return false;
}

function finish(): never
{
    global $fails, $tmp;
    if ($fails) {
        $log = preg_grep('/\] 127\.0\.0\.1:\d+ (Accepted|Closing)/', file("$tmp/server.log"), PREG_GREP_INVERT);
        echo "\n$fails FAILED\n", implode('', array_slice($log, -25));
        exit(1);
    }
    exec('rm -rf ' . escapeshellarg($tmp));
    echo "\nall passed\n";
    exit(0);
}
