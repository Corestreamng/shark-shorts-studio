<?php
/** Moving to another server: everything arrives, a wrong key or a damaged file is noticed. */
require __DIR__ . '/setup.php';
$A = signup('a@example.com');
$slug = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to descale a kettle'], $A['token'])['json']['slug'];
req('PUT', '/account/ai', ['mode' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-secret-key-123456'], $A['token']);
$sh = function (string $cmd, string $envDir): array {
    exec("ENV_DIR=$envDir PHP=" . PHP_BINARY . " bash $cmd 2>&1", $o, $rc);
    return [$rc, implode("\n", $o)];
};
[$rc, $o] = $sh("$root/move-export.sh $tmp", $tmp);
$file = glob("$tmp/studio-move-*.tar")[0] ?? '';
check($rc === 0 && $file !== '' && !is_file("{$env['STORAGE_PATH']}/maintenance"), 'packed while running', $o);
check(substr(sprintf('%o', fileperms($file)), -3) === '600', 'only the owner can read it');
// The new server: another database, folder and profile.
$db2 = "{$dbName}_2";
$pdo->exec("DROP DATABASE IF EXISTS $db2");
$pdo->exec("CREATE DATABASE $db2 CHARACTER SET utf8mb4");
mkdir("$tmp/new");
$write = fn (array $over) => file_put_contents("$tmp/new/.env", implode('', array_map(fn ($k, $v) => "$k=\"$v\"\n", array_keys($e = $over + ['DB_NAME' => $db2, 'STORAGE_PATH' => "$tmp/new/storage", 'HOSTING_PROFILE' => 'vps'] + $env), $e)));
$write(['APP_KEY' => base64_encode(random_bytes(32))]);
[$rc, $o] = $sh("$root/move-import.sh $file", "$tmp/new");
check($rc !== 0 && str_contains($o, 'APP_KEY here is not'), 'the wrong encryption key is noticed before anything changes', $o);
$write([]);
file_put_contents("$tmp/bad.tar", substr(file_get_contents($file), 0, -5000));
copy("$file.sha256", "$tmp/bad.tar.sha256");
check($sh("$root/move-import.sh $tmp/bad.tar", "$tmp/new")[0] !== 0, 'a damaged file is refused');
[$rc, $o] = $sh("$root/move-import.sh $file", "$tmp/new");
check($rc === 0 && str_contains($o, 'Everything arrived'), 'arrived', $o);
check($sh("$root/move-import.sh $file", "$tmp/new")[0] !== 0, 'it does not overwrite customers by accident');
$p2 = $port + 3;
serve([PHP_BINARY, '-t', "$root/public", '-S', "127.0.0.1:$p2", "$root/public/index.php"], "$tmp/new.log", ['ENV_DIR' => "$tmp/new"]);
wait_for($p2);
$base = "http://127.0.0.1:$p2";
$projects = req('GET', '/api/projects', token: $A['token']);
$account = req('GET', '/account', token: $A['token']);
check($projects['status'] === 200 && str_contains($projects['body'], $slug) && ($account['json']['ai']['hasKey'] ?? null) === true, 'the customer is still signed in there, with project and key', [$projects, $account['status']]);
[$rc, $o] = $sh("$root/move-export.sh --final $tmp", $tmp);
check($rc === 0 && is_file("{$env['STORAGE_PATH']}/maintenance"), 'the final copy leaves the old one paused', $o);
finish();
