<?php
// Promote an existing, confirmed account:            php bin/make-admin.php you@example.com
// Lost the phone with the sign-in codes? Remove them: php bin/make-admin.php you@example.com --reset-code
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
$email = strtolower($argv[1] ?? '');
$u = App\Db::row('SELECT id FROM users WHERE email = ? AND verified_at IS NOT NULL', [$email]);
if (!$u) {
    echo "no confirmed account with that email\n";
    exit(1);
}
App\Db::run("UPDATE users SET role = 'admin', approval = 'approved' WHERE id = ?", [$u['id']]);
if (($argv[2] ?? '') === '--reset-code') {
    App\Db::run('UPDATE users SET totp_secret = NULL WHERE id = ?', [$u['id']]);
}
App\Db::run("INSERT INTO audit (who, action, target) VALUES ('server command line', 'Made administrator', ?)", [$email]);
echo "done\n";
