<?php
/** What customers set for themselves, and moving between our AI and their own, plan included. */
require __DIR__ . '/setup.php';

$A = signup('a@example.com');
$B = signup('b@example.com');
$T = $A['token'];
$acct = fn (string $t = null) => req('GET', '/account', token: $t ?? $T)['json'];
$row = fn (string $email) => $pdo->query("SELECT * FROM users WHERE email = '$email'")->fetch(PDO::FETCH_ASSOC);
$project = function (string $slug) use ($env, $pdo) {
    return json_decode((string) @file_get_contents(glob("{$env['STORAGE_PATH']}/users/*/projects/$slug/brief.json")[0] ?? ''), true);
};

echo "what each new video starts with\n";
$old = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'Before any setting'], $T)['json']['slug'];
check(($project($old)['durationSeconds'] ?? null) === 50, 'a short plan gets a length that fits', $project($old));
$r = req('PUT', '/api/settings', ['newVideo' => ['kokoroVoice' => 'am_michael', 'voiceSpeed' => 0.88, 'durationSeconds' => 280, 'style' => 'blueprint', 'presenter' => 'none',
    'channel' => ['name' => 'Kitchen Notes', 'handle' => 'kitchen notes', 'niche' => 'home cooking']], 'providers' => ['llm' => 'gemini'], 'channel' => ['watermark' => false], 'video' => ['width' => 10]], $T);
check($r['status'] === 200 && ($r['json']['config']['newVideo']['channel']['handle'] ?? '') === '@kitchennotes', 'saved, with the handle tidied', $r['json']['config']['newVideo'] ?? $r['body']);
$local = json_decode((string) file_get_contents(glob("{$env['STORAGE_PATH']}/users/*/config/studio.local.json")[0]), true);
check(array_keys($local) === ['newVideo'], 'nothing else can be changed this way', $local);
$new = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'After the settings'], $T)['json']['slug'];
$b = $project($new);
check($b['kokoroVoice'] === 'am_michael' && $b['voiceSpeed'] === 0.88 && $b['style'] === 'blueprint' && $b['presenter'] === 'none' && $b['channel']['name'] === 'Kitchen Notes', 'a new video starts with them', $b);
check($b['durationSeconds'] === 60, 'never longer than the plan covers', $b['durationSeconds']);
check(!isset($project($old)['kokoroVoice']) && !isset($project($old)['channel']), 'older videos are left alone');
check(req('PUT', '/api/settings', ['newVideo' => ['style' => 'no-such-look']], $T)['status'] === 400, 'an unknown look is refused');
check(req('GET', '/api/settings', token: $B['token'])['json']['config']['newVideo'] ?? null === null, 'settings are per customer');
req('PUT', '/api/settings', ['newVideo' => ['style' => null, 'durationSeconds' => null]], $T);
$s = req('GET', '/api/settings', token: $T)['json']['config']['newVideo'];
check(!isset($s['style'], $s['durationSeconds']) && $s['kokoroVoice'] === 'am_michael', 'one setting can be cleared', $s);

echo "voices\n";
@mkdir($piper = "{$env['STORAGE_PATH']}/engine-data/voices/piper", 0700, true);
touch("$piper/en_US-amy-test.onnx");
touch("$piper/en_GB-alan-test.onnx");
$heard = fn () => req('GET', '/api/settings', token: $T)['json']['kokoro']['voices'] ?? [];
check(in_array('piper:en_US-amy-test', $heard(), true) && in_array('piper:en_GB-alan-test', $heard(), true), 'installed voices are offered', $heard());
$pdo->exec("INSERT INTO settings (k, v) VALUES ('hidden_voices', 'piper:en_GB-alan-test')");
check(!in_array('piper:en_GB-alan-test', $heard(), true) && in_array('piper:en_US-amy-test', $heard(), true), 'one the operator took off the list is not', $heard());
$r = req('PUT', '/api/settings', ['voice' => ['pace' => ['sentencePause' => 0.6, 'sceneTail' => 99], 'piperModel' => '/etc/passwd'], 'providers' => ['tts' => 'elevenlabs']], $T);
$local = json_decode((string) file_get_contents(glob("{$env['STORAGE_PATH']}/users/*/config/studio.local.json")[0]), true);
check($r['status'] === 200 && ($local['voice']['pace']['sentencePause'] ?? 0) === 0.6 && $local['voice']['pace']['sceneTail'] < 99, 'a customer sets their own pauses, within limits', $local['voice'] ?? $r['body']);
check(array_keys($local['voice']) === ['pace'] && !isset($local['providers']), 'but not the engine or a file', $local);
req('PUT', '/api/settings', ['voice' => ['pace' => null]], $T);

echo "pictures before the video\n";
req('POST', "/api/projects/$new/run", ['stage' => 'script'], $T);
work();
check(req('POST', "/api/projects/$new/run", ['stage' => 'stills'], $T)['status'] === 202, '"Show how they look" is allowed');
work();
check((req('GET', "/api/projects/$new/job", token: $T)['json']['state'] ?? '') === 'done', 'and it runs');

echo "account\n";
$a = $acct();
check($a['user']['view'] === 'simple' && $a['notify'] === ['video' => true, 'usage' => true], 'defaults', $a['user']);
$a = req('PUT', '/account', ['name' => 'Ann B', 'view' => 'pro', 'notifyVideo' => false], $T)['json'];
check($a['user']['name'] === 'Ann B' && $a['user']['view'] === 'pro' && !$a['notify']['video'] && $a['notify']['usage'], 'name, view and emails are saved to the account', $a);
check(req('PUT', '/account', ['name' => ' '], $T)['status'] === 422, 'a name is needed');
$d = req('GET', '/account/devices', token: $T)['json']['devices'];
check(count($d) === 1 && $d[0]['current'] && $d[0]['signedIn'], 'signed-in devices are listed', $d);
$T2 = req('POST', '/auth/login', ['email' => 'a@example.com', 'password' => 'correct horse battery'])['json']['token'];
$d = req('POST', '/account/signout-others', [], $T)['json']['devices'];
check(count($d) === 1 && req('GET', '/account', token: $T2)['status'] === 401, 'sign out everywhere else', $d);
check(req('POST', '/account/password', ['current' => 'wrong one here', 'password' => 'another good password'], $T)['status'] === 403, 'the old password is needed');
check(req('POST', '/account/password', ['current' => 'correct horse battery', 'password' => 'another good password'], $T)['status'] === 200 && mails('a@example.com', 'password of your account was changed'), 'password changed, and told');
check(req('POST', '/account/email', ['email' => 'new@example.com', 'password' => 'nope nope nope'], $T)['status'] === 403, 'changing email needs the password');
check(req('POST', '/account/email', ['email' => 'b@example.com', 'password' => 'another good password'], $T)['status'] === 200 && !mails('b@example.com', 'use this address'), 'a taken address is not revealed');
req('POST', '/account/email', ['email' => 'new@example.com', 'password' => 'another good password'], $T);
check($acct()['user']['email'] === 'a@example.com', 'nothing changes before the link is opened');
$link = mail_link('new@example.com', 'email');
check(req('POST', '/auth/email', form: ['token' => $link])['status'] === 200 && $acct()['user']['email'] === 'new@example.com', 'the new address confirms it');
check(mails('a@example.com', 'now uses new@example.com'), 'and the old one is told');
$s = req('GET', '/account/storage', token: $T)['json'];
check(count($s['videos']) === 2 && $s['videos'][0]['bytes'] > 0 && $s['videos'][0]['bytes'] >= $s['videos'][1]['bytes'] && $s['videos'][0]['title'] !== '', 'storage shows what uses space', $s);
$e = req('GET', '/account/export', token: $T);
check($e['status'] === 200 && count($e['json']['videos']) === 2 && !str_contains($e['body'], 'password') && !str_contains($e['body'], 'ai_key'), 'download my data', substr($e['body'], 0, 200));
req('POST', '/support', ['text' => 'Where is my video?'], $T);
$pdo->exec("UPDATE reports SET reply = 'On its page.', seen = 0, replied_at = UTC_TIMESTAMP()");
check($acct()['unreadSupport'] === 1, 'an answer is flagged');
$m = req('GET', '/support', token: $T)['json']['messages'];
check($m[0]['answer'] === 'On its page.' && $m[0]['new'] && $acct()['unreadSupport'] === 0, 'and read in the app', $m);

echo "email when a video is done\n";
req('PUT', '/account', ['notifyVideo' => true], $T);
req('POST', "/api/projects/$new/run", ['stage' => 'voice'], $T);
work();
check(!mails('new@example.com', 'is ready'), 'no email for a step, only for a video');

echo "own AI: free customer\n";
$q = req('GET', '/account/switch?to=own', token: $B['token'])['json'];
check($q['needsKey'] && $q['when'] === 'now' && $q['due'] === null && count($q['points']) >= 3, 'says what will happen', $q);
check(req('POST', '/account/switch', ['to' => 'own'], $B['token'])['status'] === 422, 'a key comes first');
check(req('POST', '/account/switch', ['to' => 'own', 'provider' => 'anthropic', 'apiKey' => 'bad'], $B['token'])['status'] === 422 && $row('b@example.com')['ai_mode'] === 'ours', 'a bad key changes nothing');
$r = req('POST', '/account/switch', ['to' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-key-bbbbbbbbbbbb'], $B['token']);
check($r['status'] === 200 && $r['json']['done'] && $acct($B['token'])['plan']['plan']['code'] === 'own-free' && mails('b@example.com', 'your own AI'), 'free: changed at once, plan and AI together', $r['json']);
check(req('GET', '/account/switch?to=own', token: $B['token'])['status'] === 409, 'already there');
$r = req('PUT', '/account/ai', ['mode' => 'own', 'model' => 'claude-x'], $B['token']);
check($r['status'] === 200 && $r['json']['ai']['model'] === 'claude-x', 'the model can change without the key again', $r['json']);
check(req('PUT', '/account/ai', ['mode' => 'test'], $B['token'])['status'] === 200, 'the saved key can be checked');
$r = req('POST', '/account/switch', ['to' => 'ours'], $B['token']);
$u = $row('b@example.com');
check($r['status'] === 200 && $u['ai_mode'] === 'ours' && $u['ai_key'] === null, 'back to our AI, and the key is gone', $u);
check((int) $pdo->query('SELECT COUNT(*) FROM ai_switches')->fetchColumn() === 2, 'changes are recorded');

echo "a job keeps the AI it started with\n";
req('POST', '/account/switch', ['to' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-key-bbbbbbbbbbbb'], $B['token']);
$sb = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to sharpen a knife'], $B['token'])['json']['slug'];
check(req('POST', "/api/projects/$sb/run", ['stage' => 'script'], $B['token'])['status'] === 202, 'queued with their own AI');
req('POST', '/account/switch', ['to' => 'ours'], $B['token']);
work();
check((req('GET', "/api/projects/$sb/job", token: $B['token'])['json']['state'] ?? '') === 'done', 'it still runs');
check((int) $pdo->query("SELECT COUNT(*) FROM usage_events WHERE source = 'own'")->fetchColumn() > 0 && $pdo->query('SELECT ai FROM jobs ORDER BY id DESC LIMIT 1')->fetchColumn() === null, 'on their own key, which is then forgotten');

echo "paid plans\n";
req('POST', '/auth/login', ['email' => 'b@example.com', 'password' => 'correct horse battery']);
php("App\\Db::run(\"UPDATE plans SET active = 1 WHERE code IN ('ours-creator','own-creator','own-pro','ours-pro')\");
  foreach (['ours-creator' => 500000, 'own-creator' => 300000, 'own-pro' => 900000, 'ours-pro' => 1200000] as \$c => \$n) foreach (['month' => 1, 'year' => 10] as \$p => \$x)
    App\\Db::run('INSERT INTO prices (item, item_id, period, currency, amount) SELECT \\'plan\\', id, ?, \\'NGN\\', ? FROM plans WHERE code = ?', [\$p, \$n * \$x, \$c]);
  App\\Settings::set('paystack_enabled', '1'); App\\Settings::setSecret('paystack_test_secret', 'sk_test_abc');");
$T = $B['token'];
$pay = function (string $ref, string $status = 'success') use (&$T) {
    fake('/_set', ['tx' => [$ref => ['status' => $status]]]);
    req('GET', "/billing/return?reference=$ref");
};
$buy = fn (array $in) => req('POST', '/account/switch', $in + ['currency' => 'NGN', 'period' => 'month'], $T);
$code = fn () => $acct($T)['plan']['plan']['code'];
$amount = fn (string $ref) => fake('/_state')['tx'][$ref]['amount'];
$r = req('POST', '/billing/checkout', ['plan' => 'own-creator', 'period' => 'month', 'currency' => 'NGN'], $T);
check($r['status'] === 409 && $r['json']['needKey'], 'an own-AI plan is not sold without a working key', $r['json']);
$r = req('POST', '/billing/checkout', ['plan' => 'ours-creator', 'period' => 'month', 'currency' => 'NGN'], $T);
$pay($r['json']['reference']);
check($code() === 'ours-creator', 'on a paid plan with our AI');
check(req('PUT', '/account/ai', ['mode' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-key-bbbbbbbbbbbb'], $T)['status'] === 409, 'the key alone cannot split plan and AI');
$q = req('GET', '/account/switch?to=own&plan=own-pro&period=month&currency=NGN', token: $T)['json'];
check($q['when'] === 'payment' && str_contains($q['button'], 'Pay') && str_contains(implode(' ', $q['points']), 'comes off the price'), 'the quote says what is due', $q);
$r = $buy(['to' => 'own', 'plan' => 'own-pro', 'provider' => 'anthropic', 'apiKey' => 'test-key-bbbbbbbbbbbb']);
check($r['status'] === 200 && $amount($r['json']['reference']) < 900000 && $amount($r['json']['reference']) > 390000, 'unused days come off', [$r['json'], $amount($r['json']['reference'] ?? '')]);
$pay($r['json']['reference'], 'failed');
check($code() === 'ours-creator' && $row('b@example.com')['ai_mode'] === 'ours', 'a failed payment changes nothing');
$r = $buy(['to' => 'own', 'plan' => 'own-pro']);
$pay($r['json']['reference']);
$u = $row('b@example.com');
check($code() === 'own-pro' && $u['ai_mode'] === 'own' && $u['ai_key'] !== null, 'paid: plan and AI change together', $u);
check((int) $pdo->query("SELECT COUNT(*) FROM subscriptions WHERE status <> 'ended'")->fetchColumn() === 1, 'one plan at a time');
// paid more than the new plan costs: the change waits
$r = $buy(['to' => 'ours', 'plan' => 'ours-creator']);
check(($r['json']['done'] ?? false) && $code() === 'own-pro' && $acct($T)['switching']['to'] === 'ours' && $row('b@example.com')['ai_key'] !== null, 'a cheaper plan waits for the end of the paid period', $r['json']);
$r = req('POST', '/billing/resume', [], $T);
check($acct($T)['switching'] === null, 'and can be called off');
$buy(['to' => 'ours', 'plan' => 'ours-creator']);
$pdo->exec("UPDATE subscriptions SET period_start = period_start - INTERVAL 32 DAY, period_end = period_end - INTERVAL 32 DAY WHERE status <> 'ended'");
php('App\\Billing::tick();');
$u = $row('b@example.com');
check($code() === 'ours-creator' && $u['ai_mode'] === 'ours' && $u['ai_key'] === null && $acct($T)['switching'] === null, 'on the day, plan and AI change and the key is deleted', [$code(), $u]);
// to the free plan of the other AI
$r = $buy(['to' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-key-bbbbbbbbbbbb']);
check(($r['json']['done'] ?? false) && $code() === 'ours-creator', 'moving to Free keeps what was paid for', $r['json']);
$pdo->exec("UPDATE subscriptions SET period_start = period_start - INTERVAL 32 DAY, period_end = period_end - INTERVAL 32 DAY WHERE status <> 'ended'");
php('App\\Billing::tick();');
check($code() === 'own-free' && $row('b@example.com')['ai_mode'] === 'own', 'then the change happens');
// yearly
$r = $buy(['to' => 'ours', 'plan' => 'ours-pro', 'period' => 'year']);
$pay($r['json']['reference']);
check($code() === 'ours-pro' && $row('b@example.com')['ai_key'] === null, 'from free to a yearly plan with our AI', $r['json']);
$r = $buy(['to' => 'own', 'plan' => 'own-pro', 'provider' => 'anthropic', 'apiKey' => 'test-key-bbbbbbbbbbbb']);
check(($r['json']['done'] ?? false) && $code() === 'ours-pro', 'a year paid ahead is not thrown away', $r['json']);
$pdo->exec("UPDATE subscriptions SET provider = 'google' WHERE status <> 'ended'");
$r = req('GET', '/account/switch?to=own', token: $T);
check($r['status'] === 409 && str_contains($r['json']['error'], 'Google Play'), 'a store plan is cancelled there first', $r['json']);

echo "lists come a page at a time, searched and filtered on the server\n";
$C = signup('lists@example.com');
$T = $C['token'];
$cid = (int) $row('lists@example.com')['id'];
$old = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'Before any setting'], $T)['json']['slug'];
$new = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'After the settings'], $T)['json']['slug'];
$all = req('GET', '/api/projects', token: $T)['json'];
check(is_array($all) && array_is_list($all) && count($all) >= 2 && isset($all[0]['state']), 'an app without pages still gets the whole list', $all);
$p = req('GET', '/api/projects?page=1&per=1', token: $T)['json'];
check(count($p['items']) === 1 && $p['total'] === count($all) && $p['all'] === count($all) && array_key_exists('keptUntil', $p['items'][0]), 'one page, with the total', $p);
check(req('GET', '/api/projects?page=2&per=1', token: $T)['json']['items'][0]['slug'] !== $p['items'][0]['slug'], 'the next page is the next video');
check(req('GET', '/api/projects?page=1&q=after+the+settings', token: $T)['json']['total'] === 1 && req('GET', '/api/projects?page=1&q=zzz', token: $T)['json']['total'] === 0, 'searched');
$pdo->exec("INSERT INTO jobs (user_id, slug, stage, payload, state, log) VALUES ($cid, '$new', 'video', '{}', 'queued', '')");
$m = req('GET', "/api/projects?page=1&state=making&making=$old", token: $T)['json'];
check($m['total'] === 1 && $m['items'][0]['slug'] === $new, 'filtered by state, and what is being made cannot be claimed by the app', $m);
$pdo->exec("DELETE FROM jobs WHERE state = 'queued'");
$st = req('GET', '/account/storage?per=1', token: $T)['json'];
check(count($st['videos']) === 1 && $st['total'] === count($all) && req('GET', '/account/storage?q=after+the', token: $T)['json']['total'] === 1, 'storage pages and searches', $st);
$pdo->exec("INSERT INTO reports (user_id, email, kind, slug, body, reply) VALUES ($cid, 'lists@example.com', 'support', '', 'Where is my receipt', 'Under AI and plan')");
$pdo->exec("INSERT INTO reports (user_id, email, kind, slug, body) VALUES ($cid, 'lists@example.com', 'support', '', 'The voice is odd')");
$help = fn (string $q) => req('GET', "/support?$q", token: $T)['json'];
check($help('per=1')['total'] >= 2 && count($help('per=1')['messages']) === 1 && $help('q=receipt')['total'] === 1 && $help('state=waiting&q=voice')['total'] === 1 && $help('state=answered&q=voice')['total'] === 0, 'messages page, search and filter', $help(''));
$r = req('GET', '/billing/receipts?page=1&per=2', token: $T)['json'];
check(isset($r['receipts'], $r['total']) && count($r['receipts']) <= 2 && req('GET', '/billing/receipts?page=1&q=zzz', token: $T)['json']['total'] === 0, 'receipts page and search', $r);
check(req('GET', '/account/devices?per=1', token: $T)['json']['devices'][0]['current'] === true, 'devices page, this one first');
check(req('GET', '/billing/receipts')['status'] === 401, 'only for yourself');

echo "every call the app can make is one the service answers\n";
$C = signup('c@example.com')['token'];
$slug = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'Every button'], $C)['json']['slug'];
// Only the self-host app shows the screens that make these.
$selfHost = ['/settings/keys', '/settings/test-llm', '/settings/models', '/cli', '/resources', '/settings/install-voice', '/assets-folder', '/assets/import'];
preg_match_all("/_send\('([A-Z]+)', '([^'{]+)/", file_get_contents(__DIR__ . '/../../app/lib/api.dart'), $calls, PREG_SET_ORDER);
$checked = 0;
foreach ($calls as [, $method, $path]) {
    $path = preg_replace('/\$qs\b|\$$/', '', strtr($path, ['$slug' => $slug, '$rev' => '1', '$scene' => 's1', '$id' => 'abc']));
    foreach ($selfHost as $only) {
        if (str_contains($path, $only)) {
            continue 2;
        }
    }
    $r = req($method, "/api$path", $method === 'GET' || $method === 'DELETE' ? null : ['x' => 1], $C);
    check(($r['json']['error'] ?? '') !== 'Not available', "allowed: $method $path", $r['json']);
    $checked++;
}
check($checked > 40, 'the app\'s calls were found', $checked);
preg_match_all("/(?:runStage\(context, |'stage': )'([a-z]+)'/", implode('', array_map('file_get_contents', array_merge(glob(__DIR__ . '/../../app/lib/screens/*.dart'), glob(__DIR__ . '/../../app/lib/screens/steps/*.dart')))), $stages);
foreach (array_unique($stages[1]) as $stage) {
    check((req('POST', "/api/projects/$slug/run", ['stage' => $stage], $C)['json']['error'] ?? '') !== 'Not available', "allowed stage: $stage");
    req('DELETE', "/api/projects/$slug/job", token: $C);
}


echo "admin voices\n";
exec(PHP_BINARY . " $root/bin/make-admin.php c@example.com");
$r = req('POST', '/admin/login', form: ['email' => 'c@example.com', 'password' => 'correct horse battery']);
$cookie = 'Cookie: ' . explode(';', $r['headers']['set-cookie'] ?? '')[0];
$page = req('GET', '/admin/voices', headers: [$cookie]);
check($page['status'] === 200 && str_contains($page['body'], 'en_US-amy-test') && str_contains($page['body'], 'Installed on this server'), 'the Voices page lists what is installed', substr($page['body'], -500));
preg_match('/name="csrf" value="([^"]+)"/', $page['body'], $m);
$post = fn (string $p, array $f) => req('POST', "/admin/$p", headers: [$cookie], form: ['csrf' => $m[1]] + $f);
$all = ['piper:en_US-amy-test', 'piper:en_GB-alan-test'];
$post('voices-offered', ['all' => $all, 'on' => ['piper:en_GB-alan-test']]);
check(in_array('piper:en_GB-alan-test', $heard(), true) === true && !in_array('piper:en_US-amy-test', $heard(), true), 'ticking decides what customers get', $heard());
check($post('voices-offered', ['all' => $all])['status'] === 422, 'at least one voice stays');
check($post('voice-resource', ['do' => 'install', 'resource' => 'browser'])['status'] === 400 && $post('voice-resource', ['do' => 'install', 'resource' => 'piper-voices', 'option' => 'a;rm -rf /'])['status'] === 400, 'only voices and sounds can be asked for');
check($post('voice-resource', ['do' => 'remove', 'resource' => 'piper-voices', 'option' => 'en_GB-alan-test'])['status'] === 303, 'a removal is queued');
check($post('voice-resource', ['do' => 'remove', 'resource' => 'audio-pack'])['status'] === 409, 'one at a time');
work();
exec(PHP_BINARY . ' -r ' . escapeshellarg("require '$root/vendor/autoload.php'; App\\Env::load('$root'); App\\Voices::runTask();") . ' 2>&1', $out);
check(!is_file("$piper/en_GB-alan-test.onnx") && str_contains(req('GET', '/admin/voices', headers: [$cookie])['body'], 'Last finished'), 'and the worker does it', $out);

echo "admin styles\n";
check(req('GET', '/admin/styles')['status'] === 401, 'styles admin requires sign-in');
$sp = req('GET', '/admin/styles', headers: [$cookie]);
check($sp['status'] === 200 && str_contains($sp['body'], 'Show in app') && str_contains($sp['body'], 'Show on home') && str_contains($sp['body'], 'storybook-paper-cutout'), 'Styles page lists styles with app and home checkboxes');
check(str_contains($sp['body'], 'Film') && str_contains($sp['body'], 'SharkFrames') && str_contains($sp['body'], 'Pictures'), 'Styles page shows mixed engine badges');
check(!preg_match('/doorlessai|explainer-video|crazy mei/i', $sp['body']), 'Styles page does not expose upstream repo names');
check(req('GET', '/admin/styles/storybook-paper-cutout/poster', headers: [$cookie])['status'] === 200, 'admin can preview bundled style poster');
check(req('GET', '/admin/styles/prism-vector-cosmos/poster', headers: [$cookie])['status'] === 200, 'admin can preview engine style poster');

$post('styles-offered', [
    'all' => ['storybook-paper-cutout', 'prism-vector-cosmos'],
    'app' => ['prism-vector-cosmos'],
    'home' => ['prism-vector-cosmos'],
]);
$catAfter = req('GET', '/api/catalog', token: $C)['json']['artStyles'] ?? [];
$catIds = array_column($catAfter, 'id');
check(!in_array('storybook-paper-cutout', $catIds, true) && in_array('prism-vector-cosmos', $catIds, true), 'unticking Show in app hides that style from customers', count($catIds));
$homeAfter = req('GET', '/')['body'];
$examplesAfter = req('GET', '/examples')['body'];
check(!str_contains($homeAfter, 'storybook-paper-cutout.mp4') && !str_contains($examplesAfter, 'storybook-paper-cutout.mp4'), 'unticking Show on home removes the style from home and examples');
check(str_contains($examplesAfter, '/site/style/prism-vector-cosmos/preview'), 'ticking Show on home adds the style to examples');
check(req('GET', '/site/style/prism-vector-cosmos/poster')['status'] === 200, 'public home style poster serves for selected home style');
check(req('GET', '/site/style/keynote-bento-wall/poster')['status'] === 404, 'public home style poster refuses unselected styles');

$post('styles-offered', ['reset_home' => '1']);
$homeReset = req('GET', '/')['body'];
check(str_contains($homeReset, '12 sample looks') && str_contains($homeReset, 'storybook-paper-cutout.mp4'), 'resetting home restores the 12 default sample looks');

finish();
