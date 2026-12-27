<?php
/**
 * End to end against a real MySQL and the real engine, with offline AI. Needs an EMPTY throwaway database:
 *   TEST_DB_PORT=3306 TEST_DB_NAME=sharktest TEST_DB_USER=t TEST_DB_PASS=testpass php tests/e2e.php
 * It drops every table in that database first.
 */
$root = dirname(__DIR__);
$tmp = sys_get_temp_dir() . '/shark-e2e-' . bin2hex(random_bytes(4));
mkdir($tmp);
$port = (int) (getenv('TEST_PORT') ?: 8911);
$base = "http://127.0.0.1:$port";
$dbName = getenv('TEST_DB_NAME') ?: 'sharktest';
$env = [
    'APP_URL' => $base, 'APP_KEY' => base64_encode(random_bytes(32)),
    'DB_HOST' => '127.0.0.1', 'DB_PORT' => getenv('TEST_DB_PORT') ?: '3306', 'DB_NAME' => $dbName,
    'DB_USER' => getenv('TEST_DB_USER') ?: 't', 'DB_PASS' => getenv('TEST_DB_PASS') ?: 'testpass',
    'MAIL_HOST' => 'log', 'ALLOWED_EMAILS' => '@example.com', 'AI_TEST_MODE' => 'mock', 'ENGINE_DIR' => dirname($root), 'STORAGE_PATH' => "$tmp/storage",
    'NODE_BIN' => trim((string) shell_exec('command -v node')), 'ENGINE_TTS' => 'silent', 'ENGINE_IMAGE' => 'placeholder',
    'APP_RETURN_URLS' => "$base/app/,sharkshorts://auth", 'GOOGLE_CLIENT_ID' => 'test-client', 'MAX_PROJECTS_PER_USER' => '3',
    'EXPLAINER_ROOT' => getenv('EXPLAINER_ROOT') ?: getenv('HOME') . '/.cache/doorlessai/explainer-video',
];
file_put_contents("$tmp/.env", implode('', array_map(fn ($k, $v) => "$k=\"$v\"\n", array_keys($env), $env)));
putenv("ENV_DIR=$tmp");

$pdo = new PDO("mysql:host=127.0.0.1;port={$env['DB_PORT']};dbname=$dbName", $env['DB_USER'], $env['DB_PASS'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $t) {
    $pdo->exec("DROP TABLE `$t`");
}
$pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
passthru(PHP_BINARY . " $root/bin/migrate.php", $rc);
$rc === 0 || exit(1);

$server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", "$root/public/index.php"], [1 => ['file', "$tmp/server.log", 'w'], 2 => ['file', "$tmp/server.log", 'a']], $pipes);
for ($i = 0; $i < 100 && !@fsockopen('127.0.0.1', $port); $i++) {
    usleep(100000);
}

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

echo "accounts\n";
$r = req('POST', '/auth/register', ['email' => 'a@example.com', 'name' => 'Ann', 'password' => 'short']);
check($r['status'] === 422, 'short password refused', $r['json']);
$r = req('POST', '/auth/register', ['email' => 'a@example.com', 'name' => 'Ann', 'password' => 'correct horse battery']);
check($r['status'] === 200, 'sign up', $r['body']);
$r = req('POST', '/auth/login', ['email' => 'a@example.com', 'password' => 'correct horse battery']);
check($r['status'] === 403, 'cannot sign in before confirming', $r['json']);
$token = mail_link('a@example.com', 'verify');
check(req('GET', "/auth/verify?token=$token")['status'] === 200 && req('POST', '/auth/login', ['email' => 'a@example.com', 'password' => 'correct horse battery'])['status'] === 403, 'opening the link alone does not confirm (mail scanners)');
check(req('POST', '/auth/verify', form: ['token' => $token])['status'] === 200, 'confirm email');
check(req('POST', '/auth/verify', form: ['token' => $token])['status'] === 400, 'confirm link works once');
$A = req('POST', '/auth/login', ['email' => 'a@example.com', 'password' => 'correct horse battery'])['json'];
check(isset($A['token'], $A['mediaKey']), 'sign in');
check(req('POST', '/auth/login', ['email' => 'a@example.com', 'password' => 'wrong password here'])['status'] === 401, 'wrong password refused');
$again = req('POST', '/auth/register', ['email' => 'a@example.com', 'name' => 'x', 'password' => 'another password!'])['json'];
check(($again['message'] ?? '') === 'Check your email for a link to finish signing up.', 'existing email is not revealed', $again);
$B = signup('b@example.com');
check(isset($B['token']), 'second user');
check(req('GET', '/api/projects')['status'] === 401, 'no token, no API');
check(req('GET', '/api/projects', token: $A['sessionId'] . '.nonsense')['status'] === 401, 'forged token refused');

$r = req('POST', '/auth/register', ['email' => 'stranger@elsewhere.test', 'name' => 'S', 'password' => 'correct horse battery']);
check($r['status'] === 403, 'sign-up is invite-only until opened', $r['json']);

echo "projects and isolation\n";
$r = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to descale a kettle', 'assetsDir' => '/etc', 'docsDir' => '/etc'], $A['token']);
check($r['status'] === 201, 'create a project', $r['json'] ?? $r['body']);
$slug = $r['json']['slug'] ?? 'none';
$brief = json_decode((string) @file_get_contents(glob("{$env['STORAGE_PATH']}/users/*/projects/$slug/brief.json")[0] ?? ''), true);
check($brief && empty($brief['assetsDir']) && empty($brief['docsDir']), 'server folders cannot be attached to a project', $brief);
check(count(req('GET', '/api/projects', token: $A['token'])['json'] ?? []) === 1, 'owner sees it');
check(req('GET', '/api/projects', token: $B['token'])['json'] === [], 'another user sees nothing');
foreach ([['GET', ''], ['GET', '/script'], ['GET', '/download/all'], ['GET', '/video'], ['DELETE', ''], ['POST', '/run']] as [$m, $sub]) {
    check(req($m, "/api/projects/$slug$sub", null, $B['token'])['status'] === 404, "another user: $m project$sub is 404");
}
foreach (['/api/settings/keys' => 'PUT', '/api/settings' => 'PUT', '/api/settings/test-llm' => 'POST', '/api/settings/models' => 'GET', '/api/cli' => 'POST', '/api/resources' => 'GET', '/api/resources/install' => 'POST',
    "/api/projects/$slug/assets-folder?dir=/etc" => 'GET', "/api/projects/$slug/assets/import" => 'POST', '/api/settings/install-voice' => 'POST'] as $p => $m) {
    check(req($m, $p, $m === 'GET' ? null : ['x' => 1], $A['token'])['status'] === 404, "closed: $m $p");
}
check(req('POST', "/api/projects/$slug/run", ['stage' => 'resource'], $A['token'])['status'] === 404, 'closed: install through run');
check(req('GET', "/api/projects/..%2F..%2F..%2Fetc/script", token: $A['token'])['status'] === 404, 'no path tricks');
$r = req('GET', '/api/settings', token: $A['token']);
check($r['status'] === 200 && !str_contains($r['body'], $env['STORAGE_PATH']) && !str_contains($r['body'], $env['ENGINE_DIR']), 'settings show no server paths', substr($r['body'], 0, 300));
$r = req('GET', '/api/health', token: $A['token']);
check($r['status'] === 200 && $r['json']['workspace'] === '' && $r['json']['saas'] === true, 'health', $r['json']);
check(req('GET', '/api/catalog', token: $A['token'])['status'] === 200, 'catalog');

echo "queue, AI use, files\n";
$r = req('POST', "/api/projects/$slug/run", ['stage' => 'script'], $A['token']);
check($r['status'] === 202 && $r['json']['state'] === 'running', 'script job is queued', $r['json'] ?? $r['body']);
check(req('POST', "/api/projects/$slug/run", ['stage' => 'script'], $A['token'])['status'] === 409, 'one job at a time per user');
check(str_contains($r['json']['log'][0] ?? '', 'minute') || str_contains($r['json']['log'][0] ?? '', 'line'), 'queue position is shown', $r['json']['log'] ?? null);
work();
$j = req('GET', "/api/projects/$slug/job", token: $A['token'])['json'];
check(($j['state'] ?? '') === 'done', 'worker finishes the script', $j);
$p = req('GET', "/api/projects/$slug", token: $A['token']);
check(count($p['json']['script']['scenes'] ?? []) >= 3, 'script exists', substr($p['body'], 0, 300));
check(!str_contains($p['body'], $env['STORAGE_PATH']), 'no server paths in the project');
$acct = req('GET', '/account', token: $A['token'])['json'];
check(($acct['ai']['used'] ?? 0) > 0, 'tokens are counted', $acct['ai'] ?? null);
check(req('GET', '/account', token: $B['token'])['json']['ai']['used'] === 0, 'per user');

req('POST', "/api/projects/$slug/run", ['stage' => 'voice'], $A['token']);
work();
$j = req('GET', "/api/projects/$slug/job", token: $A['token'])['json'];
check(($j['state'] ?? '') === 'done', 'voice job', $j);

$path = "/api/projects/$slug/voice-clip/all";
$exp = time() + 3600;
$sig = rtrim(strtr(base64_encode(hash_hmac('sha256', "$path\n$exp", $A['mediaKey'], true)), '+/', '-_'), '=');
$signed = "$path?u={$A['sessionId']}&s=$exp.$sig";
$r = req('GET', $signed);
check($r['status'] === 200 && strlen($r['body']) > 1000, 'signed link plays without the token', [$r['status'], substr($r['body'], 0, 100)]);
$r = req('GET', $signed, headers: ['Range: bytes=0-99']);
check($r['status'] === 206 && strlen($r['body']) === 100, 'seeking (byte ranges)', $r['status']);
check(req('DELETE', "/api/projects/$slug?u={$A['sessionId']}&s=$exp.$sig")['status'] === 401, 'signed link is read only');
check(req('GET', str_replace('voice-clip/all', 'script', $signed))['status'] === 401, 'signed link covers one path only');
check(req('GET', str_replace($A['sessionId'], $B['sessionId'], $signed))['status'] === 401, 'signed link is bound to its session');
$r = req('GET', "/api/projects/$slug/download/all", token: $A['token']);
check($r['status'] === 200 && str_starts_with($r['body'], 'PK'), 'download everything as a zip', $r['status']);
$r = req('GET', "/api/projects/$slug/downloads", token: $A['token']);
check($r['status'] === 200 && count($r['json']['files'] ?? []) > 0, 'file list', $r['json']);

echo "own AI key and allowance\n";
$r = req('PUT', '/account/ai', ['mode' => 'own', 'provider' => 'anthropic', 'apiKey' => 'bad-key'], $A['token']);
check($r['status'] === 422, 'a bad key is explained', $r['json']);
$r = req('PUT', '/account/ai', ['mode' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-secret-key-123456'], $A['token']);
check($r['status'] === 200 && $r['json']['ai']['hasKey'] && !str_contains($r['body'], 'test-secret'), 'key saved, never returned', $r['json']);
check(!str_contains((string) $pdo->query("SELECT ai_key FROM users WHERE email='a@example.com'")->fetchColumn(), 'test-secret'), 'key is encrypted in the database');
$pdo->exec("UPDATE users SET token_allowance = 0 WHERE email IN ('a@example.com','b@example.com')");
$r = req('POST', "/api/projects/$slug/run", ['stage' => 'script', 'force' => true], $A['token']);
check($r['status'] === 202, 'own key is not limited by our allowance', $r['json']);
work();
check((int) $pdo->query("SELECT COUNT(*) FROM usage_events WHERE source='own'")->fetchColumn() > 0, 'own-key use is tracked too');
$sb = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to sharpen a knife'], $B['token'])['json']['slug'];
$r = req('POST', "/api/projects/$sb/run", ['stage' => 'script'], $B['token']);
check($r['status'] === 402, 'allowance used up is explained', $r['json']);
req('POST', "/api/projects/$sb/run", ['stage' => 'voice'], $B['token']);
$r = req('DELETE', "/api/projects/$sb/job", token: $B['token']);
check(($r['json']['state'] ?? '') === 'error' && $r['json']['error'] === 'Cancelled by user', 'cancel a waiting job', $r['json']);
req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'Second thing'], $B['token']);
req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'Third thing'], $B['token']);
check(req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'Fourth thing'], $B['token'])['status'] === 403, 'project limit');

echo "google, reset, admin, deletion\n";
$verifier = bin2hex(random_bytes(32));
$challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
$r = req('GET', "/auth/google/start?challenge=$challenge&return=" . urlencode('sharkshorts://auth'));
check($r['status'] === 302 && str_contains($r['headers']['location'] ?? '', 'accounts.google.com'), 'Google sign-in redirects', $r);
check(req('GET', "/auth/google/start?challenge=$challenge&return=" . urlencode('https://evil.example/'))['status'] === 400, 'unknown return address refused');
check(req('POST', '/auth/exchange', ['code' => 'nope', 'verifier' => $verifier])['status'] === 401, 'made-up sign-in code refused');
req('POST', '/auth/forgot', ['email' => 'b@example.com']);
$t = mail_link('b@example.com', 'reset');
check(req('POST', '/auth/reset', form: ['token' => $t, 'password' => 'a brand new password'])['status'] === 200, 'reset password');
check(req('GET', '/account', token: $B['token'])['status'] === 401, 'reset signs out old sessions');
$B = req('POST', '/auth/login', ['email' => 'b@example.com', 'password' => 'a brand new password'])['json'];

check(req('POST', '/admin/login', form: ['email' => 'a@example.com', 'password' => 'correct horse battery'])['status'] === 403, 'normal user cannot open admin');
exec(PHP_BINARY . " $root/bin/make-admin.php a@example.com");
$r = req('POST', '/admin/login', form: ['email' => 'a@example.com', 'password' => 'correct horse battery']);
$cookie = 'Cookie: ' . explode(';', $r['headers']['set-cookie'] ?? '')[0];
check($r['status'] === 303 && str_contains($r['headers']['set-cookie'] ?? '', 'HttpOnly'), 'admin signs in', $r['headers']);
foreach (['/admin', '/admin/jobs', '/admin/offer', '/admin/content', '/admin/reports'] as $page) {
    $r = req('GET', $page, headers: [$cookie]);
    check($r['status'] === 200 && str_contains($r['body'], 'Sign out'), "admin page $page", $r['status']);
}
$admin = req('GET', '/admin', headers: [$cookie])['body'];
check(str_contains($admin, 'b@example.com') && str_contains($admin, 'AI use this month'), 'users and token use are listed');
preg_match('/name="csrf" value="([^"]+)"/', $admin, $m);
$csrf = $m[1] ?? '';
check(req('POST', '/admin/content', headers: [$cookie], form: ['intro_text' => 'hacked'])['status'] === 403, 'CSRF token required');
req('POST', '/admin/content', headers: [$cookie], form: ['csrf' => $csrf, 'intro_text' => '<b>Hello</b>', 'announcement' => 'New looks']);
$c = req('GET', '/content')['json'];
check($c['intro_text'] === '<b>Hello</b>' && $c['announcement'] === 'New looks', 'content is editable', $c);
req('POST', '/admin/offer', headers: [$cookie], form: ['csrf' => $csrf, 'offer_title' => 'Free starter', 'free_allowance' => '1234']);
check(req('GET', '/account', token: $B['token'])['json']['ai']['offer']['title'] === 'Free starter', 'the offering is editable');
$look = req('GET', '/api/catalog', token: $A['token'])['json']['artStyles'][0]['id'];
req('POST', '/admin/content', headers: [$cookie], form: ['csrf' => $csrf, 'hidden_looks' => $look]);
check(!in_array($look, array_column(req('GET', '/api/catalog', token: $A['token'])['json']['artStyles'], 'id'), true), 'hidden looks are not offered', $look);
$bid = (int) $pdo->query("SELECT id FROM users WHERE email='b@example.com'")->fetchColumn();
req('POST', '/admin/suspend', headers: [$cookie], form: ['csrf' => $csrf, 'id' => $bid, 'on' => 1]);
check(req('GET', '/account', token: $B['token'])['status'] === 401, 'suspended user is signed out');
req('POST', '/admin/suspend', headers: [$cookie], form: ['csrf' => $csrf, 'id' => $bid, 'on' => 0]);
$B = req('POST', '/auth/login', ['email' => 'b@example.com', 'password' => 'a brand new password'])['json'];
check(req('POST', '/report', ['slug' => $sb, 'text' => 'This said something wrong'], $B['token'])['status'] === 200, 'report content');
check(req('DELETE', '/account', token: $B['token'])['status'] === 200, 'delete account');
check(!is_dir("{$env['STORAGE_PATH']}/users/$bid"), 'its files are removed');
check(req('POST', '/auth/login', ['email' => 'b@example.com', 'password' => 'a brand new password'])['status'] === 401, 'and it cannot sign in');
check(count(req('GET', '/api/projects', token: $A['token'])['json']) === 1, 'other accounts are untouched');

proc_terminate($server);
if ($fails) {
    echo "\n$fails FAILED. Server log: $tmp/server.log\n";
    echo substr((string) file_get_contents("$tmp/server.log"), -3000);
    exit(1);
}
exec('rm -rf ' . escapeshellarg($tmp));
echo "\nall passed\n";
