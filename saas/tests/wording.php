<?php
/** The word list from docs/WORDING.md, checked on every page, email and message customers can read. */
require dirname(__DIR__) . '/vendor/autoload.php';
$root = dirname(__DIR__, 2);
$banned = '/\b(seamless\w*|effortless\w*|frictionless|unlock\w*|unleash\w*|supercharg\w*|elevat(?:e|es|ing)|empower\w*|leverag\w*|utili[sz]\w*|revolutionary|game-changing|cutting-edge|next-generation|state-of-the-art|world-class|ai-powered|powered by ai|oops|whoops|uh-oh|in order to|please note|quota)\b|—/iu';
$developer = '/\b(invalid|render(?:ing|ed)?|payload|webhook)\b/iu';
$found = 0;
$n = 0;
$see = function (string $where, string $text, bool $strict = true) use (&$found, &$n, $banned, $developer) {
    $n++;
    if (preg_match($banned, $text, $m) || ($strict && preg_match($developer, $text, $m))) {
        $found++;
        echo "  FAIL  $where: \"$m[0]\" in: " . mb_substr(trim($text), 0, 140) . "\n";
    }
};
foreach (App\Mailer::TEMPLATES as $id => [, $subject, $text]) {
    $see("email $id", "$subject\n$text");
}
foreach (glob("$root/saas/views/*.txt") as $f) {
    $see(basename($f), file_get_contents($f));
}
$see('questions', App\Site::FAQ);
foreach (App\Settings::DEFAULTS as $k => $v) {
    $see("setting $k", $v);
}
/** Text a person can read inside PHP code: quoted strings with a space in them. */
foreach (['Site', 'Auth', 'Account', 'Billing', 'Plan', 'Gateway', 'Ai', 'Jobs', 'App', 'Switching'] as $c) {
    foreach (token_get_all(file_get_contents("$root/saas/src/$c.php")) as $t) {
        if (is_array($t) && in_array($t[0], [T_CONSTANT_ENCAPSED_STRING, T_ENCAPSED_AND_WHITESPACE], true) && preg_match('/^[\'"]?[A-Z<].* .*/s', $t[1]) && !preg_match('/^[\'"]?(SELECT|INSERT|UPDATE|DELETE|REPLACE|Content-|X-|Access-)/', $t[1])) {
            $see("$c.php:$t[2]", strip_tags($t[1]));
        }
    }
}
/** The hosted app's own screens. */
foreach (glob("$root/app/lib/saas/*.dart") as $f) {
    foreach (file($f) as $i => $line) {
        if (preg_match('#^\s*//#', $line)) {
            continue;
        }
        preg_match_all('/\'((?:[^\'\\\\]|\\\\.)*)\'|"((?:[^"\\\\]|\\\\.)*)"/', $line, $m);
        foreach (array_merge($m[1], $m[2]) as $s) {
            if (str_contains($s, ' ')) {
                $see(basename($f) . ':' . ($i + 1), $s);
            }
        }
    }
}
echo $found ? "\n$found to reword, see docs/WORDING.md\n" : "  ok    $n texts follow docs/WORDING.md\n";
exit($found ? 1 : 0);
