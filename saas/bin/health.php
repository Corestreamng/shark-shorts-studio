<?php
// Can this installation work? Used by update.sh and the containers.  php bin/health.php   (exit code 0 = yes)
require __DIR__ . '/../vendor/autoload.php';
$bad = [];
$check = function (string $what, callable $f) use (&$bad) {
    try {
        $r = $f();
        $ok = $r === true;
    } catch (Throwable $e) {
        [$ok, $r] = [false, $e->getMessage()];
    }
    echo $ok ? '  ok    ' : '  WRONG ', $what, $ok ? '' : ": $r", "\n";
    $ok || $bad[] = $what;
};
$check('settings', function () {
    App\Env::load(dirname(__DIR__));
    foreach (['APP_URL', 'APP_KEY', 'DB_NAME', 'DB_USER'] as $k) {
        if (App\Env::get($k) === '') {
            return "$k is empty";
        }
    }
    return strlen((string) base64_decode(App\Env::get('APP_KEY'), true)) === 32 ? true : 'APP_KEY must be 32 random bytes in base64';
});
$check('database', fn () => (int) App\Db::value('SELECT COUNT(*) FROM users') >= 0);
$check('database is up to date', function () {
    $have = array_column(App\Db::all('SELECT name FROM migrations'), 'name');
    $missing = array_diff(array_map('basename', glob(dirname(__DIR__) . '/migrations/*.sql')), $have);
    return $missing ? 'run bin/migrate.php for ' . implode(', ', $missing) : true;
});
$check('encryption key fits the stored data', function () {
    $sealed = App\Db::value('SELECT ai_key FROM users WHERE ai_key IS NOT NULL LIMIT 1') ?? App\Db::value("SELECT v FROM settings WHERE k LIKE 'secret\\_%' AND v <> '' LIMIT 1");
    return $sealed === null || App\Crypto::open((string) $sealed) !== null ? true : 'APP_KEY is not the key this database was made with';
});
$check('files can be written', fn () => is_writable(App\Env::storage('users')) ? true : App\Env::storage('users'));
if (App\Env::get('RENDER_MODE', 'local') === 'local') {
    $check('engine', function () {
        $r = App\Engine::call(0, 'GET', '/api/catalog');
        $said = (string) file_get_contents($r['body']);
        unlink($r['body']);
        return !empty(json_decode($said, true)['artStyles']) ? true : 'it answered: ' . substr($said, 0, 300);
    });
} else {
    $check('renderer password', fn () => strlen(App\Env::get('WORKER_KEY')) >= 32 ? true : 'WORKER_KEY must have 32 characters or more');
}
exit($bad ? 1 : 0);
