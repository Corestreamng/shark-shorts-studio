<?php
/** A clean website on the test database. Drops every table there first. */
require __DIR__ . '/lib.php';
$root = dirname(__DIR__);
$tmp = sys_get_temp_dir() . '/shark-e2e-' . bin2hex(random_bytes(4));
mkdir($tmp);
$port = (int) (getenv('TEST_PORT') ?: 8911);
$base = "http://127.0.0.1:$port";
$fakePort = $port + 1;
$dbName = getenv('TEST_DB_NAME') ?: 'sharktest';
$env = [
    'APP_URL' => $base, 'WORKER_KEY' => bin2hex(random_bytes(24)), 'SERVER_GEMINI_API_KEY' => 'server-gemini-key', 'APP_KEY' => base64_encode(random_bytes(32)),
    'DB_HOST' => '127.0.0.1', 'DB_PORT' => getenv('TEST_DB_PORT') ?: '3306', 'DB_NAME' => $dbName,
    'DB_USER' => getenv('TEST_DB_USER') ?: 't', 'DB_PASS' => getenv('TEST_DB_PASS') ?: 'testpass',
    'MAIL_HOST' => 'log', 'ALLOWED_EMAILS' => '@example.com', 'AI_TEST_MODE' => 'mock', 'ENGINE_DIR' => dirname($root), 'STORAGE_PATH' => "$tmp/storage",
    'NODE_BIN' => trim((string) shell_exec('command -v node')), 'ENGINE_TTS' => 'silent', 'ENGINE_IMAGE' => 'placeholder',
    'APP_RETURN_URLS' => "$base/app/,sharkshorts://auth", 'GOOGLE_CLIENT_ID' => 'test-client', 'PAYSTACK_API' => "http://127.0.0.1:$fakePort",
    'GOOGLE_TOKEN_URL' => "http://127.0.0.1:$fakePort/token", 'GOOGLE_PLAY_API' => "http://127.0.0.1:$fakePort", 'APPLE_API' => "http://127.0.0.1:$fakePort/live", 'APPLE_SANDBOX_API' => "http://127.0.0.1:$fakePort/sandbox",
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

serve([PHP_BINARY, '-S', "127.0.0.1:$fakePort", __DIR__ . '/fake.php'], "$tmp/fake.log", ['FAKE_STATE' => "$tmp/fake.json"]);
serve([PHP_BINARY, '-t', "$root/public", '-S', "127.0.0.1:$port", "$root/public/index.php"], "$tmp/server.log");
wait_for($port);
wait_for($fakePort);
