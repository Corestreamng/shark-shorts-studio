<?php
// Promote an existing, confirmed account: php bin/make-admin.php you@example.com
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
$n = App\Db::run("UPDATE users SET role = 'admin' WHERE email = ? AND verified_at IS NOT NULL", [strtolower($argv[1] ?? '')])->rowCount();
echo $n ? "done\n" : "no confirmed account with that email (or already an admin)\n";
