<?php
// Inside the web container: one customer, from sign-up to a finished video. Used by docker/test.sh.
$call = function (string $m, string $p, mixed $body = null, string $token = '', bool $form = false): array {
    $ch = curl_init("http://127.0.0.1$p");
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $m, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => array_filter([$form ? null : 'Content-Type: application/json', $token ? "Authorization: Bearer $token" : null])] + ($body === null ? [] : [CURLOPT_POSTFIELDS => $form ? http_build_query($body) : json_encode($body)]));
    $r = (string) curl_exec($ch);
    return [curl_getinfo($ch, CURLINFO_HTTP_CODE), json_decode($r, true), $r];
};
$must = function (bool $ok, string $what, mixed $got = null): void {
    echo $ok ? '  ok    ' : '  FAIL  ', $what, $ok ? '' : ' -> ' . substr(json_encode($got), 0, 1500), "\n";
    $ok || exit(1);
};
$who = ['email' => 'try@example.com', 'password' => 'correct horse battery', 'name' => 'Try'];
$must($call('POST', '/auth/register', $who)[0] === 200, 'sign up');
preg_match('#verify\?token=([\w-]+)#', (string) file_get_contents('/data/mail.log'), $m);
$call('POST', '/auth/verify', ['token' => $m[1] ?? ''], '', true);
$t = $call('POST', '/auth/login', $who)[1]['token'] ?? '';
$must($t !== '', 'sign in');
$settings = $call('GET', '/api/settings', null, $t);
$voices = $settings[1]['kokoro']['voices'] ?? [];
$must($settings[0] === 200 && count($voices) > 0, 'the web container sees installed Kokoro voices (' . count($voices) . ')', $settings[1]['kokoro'] ?? $settings);
$preview = $call('POST', '/api/settings/pace-preview', ['text' => 'Hello world.', 'voice' => $voices[0]], $t);
$must($preview[0] === 200 && !empty($preview[1]['audio']), 'voice preview works in the web container', $preview);
$slug = $call('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to descale a kettle', 'durationSeconds' => 12], $t)[1]['slug'] ?? '';
$must($slug !== '', 'create a project');
$started = time();
$r = $call('POST', "/api/projects/$slug/run", ['stage' => 'build', 'quality' => 'draft'], $t);
$must($r[0] === 202, 'start the video', $r);
do {
    sleep(3);
    $j = $call('GET', "/api/projects/$slug/job", null, $t)[1];
} while (($j['state'] ?? '') === 'running' && time() - $started < 900);
$f = glob("/data/users/*/projects/$slug/out/$slug.mp4")[0] ?? '';
// Offline AI writes a [mock] script, which the final check refuses on purpose; the video itself must exist.
$must($f !== '' && filesize($f) > 50000, 'a real video came back from the renderer in ' . (time() - $started) . 's', $j);
exec('ffprobe -v error -show_entries stream=codec_type -of csv=p=0 ' . escapeshellarg($f), $s);
$must(in_array('video', $s, true) && in_array('audio', $s, true), 'with picture and sound', $s);
