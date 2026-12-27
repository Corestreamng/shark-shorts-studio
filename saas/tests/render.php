<?php
/** One real video through the renderer program, on a read-only disk like its container has. Takes a minute or two; run on its own. */
require __DIR__ . '/setup.php';
$A = signup('a@example.com');
$slug = req('POST', '/api/projects', ['format' => 'howto', 'topic' => 'How to descale a kettle', 'durationSeconds' => 12], $A['token'])['json']['slug'];
req('POST', "/api/projects/$slug/run", ['stage' => 'build', 'quality' => 'draft'], $A['token']);
$out = remote_worker();
$mp4 = glob("{$env['STORAGE_PATH']}/users/*/projects/$slug/out/$slug.mp4")[0] ?? '';
// The offline script is refused by the last check on purpose; the video must be there all the same.
check($mp4 !== '' && filesize($mp4) > 50000, 'a real video came back', [req('GET', "/api/projects/$slug/job", token: $A['token'])['json'], $out]);
exec('ffprobe -v error -show_entries stream=codec_type -of csv=p=0 ' . escapeshellarg($mp4), $s);
check(in_array('video', $s, true) && in_array('audio', $s, true), 'with picture and sound', $s);
check(!glob("$tmp/work/job-*"), 'the renderer keeps nothing');
finish();
