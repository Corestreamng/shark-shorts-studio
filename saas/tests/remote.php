<?php
/** The renderer on another machine: signed requests, one project's files only, AI calls counted on our side. */
require __DIR__ . '/setup.php';
$key = $env['WORKER_KEY'];
$claim = function (?string $k = null, ?int $time = null, ?string $sig = null) use ($base, $key): array {
    $time ??= time();
    $body = '{"name":"test"}';
    $GLOBALS['lastSig'] = $sig ?? "$time." . hash_hmac('sha256', "$time\nPOST /worker/claim\n$body", $k ?? $key);
    $ch = curl_init("$base/worker/claim");
    curl_setopt_array($ch, [CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json', "X-Worker-Signature: {$GLOBALS['lastSig']}"]]);
    $r = (string) curl_exec($ch);
    return ['status' => curl_getinfo($ch, CURLINFO_HTTP_CODE), 'json' => json_decode($r, true)];
};
$worker = function () use ($root, $base, $key, $tmp, $env) {
    exec('env -i PATH=' . escapeshellarg(getenv('PATH')) . " STUDIO_URL=$base WORKER_KEY=$key WORK_DIR=$tmp/work SHARK_SHORTS_STUDIO_DATA=$tmp/data EXPLAINER_ROOT=" . escapeshellarg($env['EXPLAINER_ROOT']) . " {$env['NODE_BIN']} " . dirname($root) . '/src/saas/worker.ts --once 2>&1', $out);
    return implode("\n", $out);
};

$A = signup('a@example.com');
$B = signup('b@example.com');
$slug = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to descale a kettle'], $A['token'])['json']['slug'];
$other = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'My private other project'], $A['token'])['json']['slug'];
req('POST', "/api/projects/$slug/run", ['stage' => 'script'], $A['token']);

echo "claiming\n";
check($claim(str_repeat('x', 40))['status'] === 401, 'a wrong key gets nothing');
check($claim(null, time() - 600)['status'] === 401, 'an old request gets nothing');
$r = $claim();
$job = $r['json']['job'] ?? null;
check($r['status'] === 200 && $job && !str_contains(json_encode($r['json']), 'server-gemini'), 'a job, without any AI key in it', $r);
check($claim(sig: $lastSig)['status'] === 401, 'the same request does not work twice');
check(($claim()['json'] ?? ['job' => 1])['job'] === null, 'a claimed job is not given out again');
$path = "/worker/jobs/{$job['id']}";
check(req('GET', "$path/files", token: 'nope')['status'] === 401, 'files need the job\'s password');
$tar = "$tmp/a.tar";
file_put_contents($tar, req('GET', "$path/files", token: $job['token'])['body']);
exec("tar -tf $tar", $names);
check(count(preg_grep("#^projects/$slug/#", $names)) > 0 && !preg_grep("#$other#", $names), 'only this project is sent', array_slice($names, 0, 10));

echo "a hostile renderer\n";
mkdir("$tmp/evil/projects/$slug", 0777, true);
$home = glob("{$env['STORAGE_PATH']}/users/*/projects/$slug")[0];
symlink('/etc/passwd', "$tmp/evil/projects/$slug/leak.txt");
file_put_contents("$tmp/evil/projects/$slug/fine.txt", 'fine');
@mkdir("$tmp/evil/projects/$other");
file_put_contents("$tmp/evil/projects/$other/brief.json", 'overwritten');
exec("tar -cf $tmp/evil.tar -C $tmp/evil projects");
exec("tar -rf $tmp/evil.tar -P --transform='s#.*#../../../../escaped.txt#' $tmp/evil/projects/$slug/fine.txt 2>&1");
$ch = curl_init("$base$path/files");
curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => 'PUT', CURLOPT_POSTFIELDS => file_get_contents("$tmp/evil.tar"), CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ["Authorization: Bearer {$job['token']}", 'Content-Type: application/x-tar', 'X-Deleted: ["../' . $other . '/brief.json"]']]);
curl_exec($ch);
check(!file_exists("$home/leak.txt") && !is_link("$home/leak.txt"), 'links are not accepted');
check(!glob("$tmp/escaped.txt") && !glob("{$env['STORAGE_PATH']}/escaped.txt") && !glob("{$env['STORAGE_PATH']}/users/*/escaped.txt"), 'files cannot land outside the project');
check(json_decode((string) @file_get_contents(dirname($home) . "/$other/brief.json"), true) !== null, 'another project cannot be changed or deleted');

echo "AI through us\n";
// A second website on the same database, set up for the real AI, whose address is our stand-in.
$realPort = $port + 2;
serve([PHP_BINARY, '-d', 'variables_order=EGPCS', '-S', "127.0.0.1:$realPort", "$root/public/index.php"], "$tmp/real.log", ['AI_TEST_MODE' => 'off', 'AI_UPSTREAM' => "http://127.0.0.1:$fakePort"]);
wait_for($realPort);
$pdo->exec("REPLACE INTO settings (k, v) VALUES ('ai_provider', 'gemini'), ('ai_model', 'gemini-flash-latest')");
$ai = function (string $model, string $token) use ($realPort, $job) {
    $ch = curl_init("http://127.0.0.1:$realPort/worker/ai/{$job['id']}/v1beta/models/$model:generateContent");
    curl_setopt_array($ch, [CURLOPT_POSTFIELDS => '{"contents":[]}', CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json', "x-goog-api-key: $token"]]);
    $r = (string) curl_exec($ch);
    return [curl_getinfo($ch, CURLINFO_HTTP_CODE), $r];
};
$r = $ai('gemini-flash-latest', $job['token']);
$seen = fake('/_state')['seen'];
check($r[0] === 200 && in_array('server-gemini-key', array_column($seen, 'auth'), true) && !str_contains($r[1], 'server-gemini-key'), 'the call goes out with our key, which the renderer never sees', $r);
$u = $pdo->query("SELECT * FROM usage_events WHERE job_id = {$job['id']}")->fetch(PDO::FETCH_ASSOC);
check($u && (int) $u['input_tokens'] === 1000 && (int) $u['output_tokens'] === 250, 'tokens are counted here, thinking included', $u);
check($ai('gemini-ultra-expensive', $job['token'])[0] === 403, 'only the model this account may use');
check($ai('gemini-flash-latest', 'nope')[0] === 401, 'and only with the job\'s password');
foreach (['http://example.com/', 'https://127.0.0.1/', 'https://localhost/', 'https://169.254.169.254/latest', "http://127.0.0.1:$port/"] as $u) {
    check(req('GET', "/worker/web/{$job['id']}.{$job['token']}?url=" . urlencode($u))['status'] === 400, "page look-up refused: $u");
}
$r = req('POST', "$path/log", ['lines' => ['working', '✗ ']], $job['token']);
check($r['json']['cancel'] === false, 'progress');
req('DELETE', "/api/projects/$slug/job", token: $A['token']);
check(req('POST', "$path/log", ['lines' => ['working']], $job['token'])['json']['cancel'] === true, 'cancelling reaches the renderer');
req('POST', "$path/finish", ['code' => 1, 'lines' => [], 'stopped' => 'user'], $job['token']);
$j = req('GET', "/api/projects/$slug/job", token: $A['token'])['json'];
check($j['error'] === 'Cancelled by user' && req('GET', "$path/files", token: $job['token'])['status'] === 401, 'after the job its password is dead', $j);

echo "the real renderer program\n";
$pdo->exec("REPLACE INTO settings (k, v) VALUES ('ai_provider', 'anthropic')");
foreach (['script', 'voice'] as $stage) {
    req('POST', "/api/projects/$slug/run", ['stage' => $stage], $A['token']);
    $out = $worker();
    $j = req('GET', "/api/projects/$slug/job", token: $A['token'])['json'];
    check(($j['state'] ?? '') === 'done', "$stage made remotely", [$j, $out]);
}
$p = req('GET', "/api/projects/$slug", token: $A['token']);
check(count($p['json']['script']['scenes'] ?? []) >= 3, 'the script came back');
check((int) $pdo->query("SELECT COUNT(*) FROM usage_events WHERE action = 'script' AND charged = 1 AND provider = 'mock'")->fetchColumn() > 0, 'use is recorded');
check(!glob("$tmp/work/job-*"), 'the renderer keeps nothing');
check(!str_contains(json_encode($j), $tmp), 'no folder names in the log');
$pdo->exec("UPDATE users SET suspended = 1 WHERE email = 'a@example.com'");
$pdo->exec("INSERT INTO jobs (user_id, slug, stage, payload, log) SELECT id, '$slug', 'voice', '{}', '' FROM users WHERE email = 'a@example.com'");
$worker();
check($pdo->query('SELECT error FROM jobs ORDER BY id DESC LIMIT 1')->fetchColumn() === 'Account unavailable', 'a suspended customer\'s waiting job is not made');
finish();
