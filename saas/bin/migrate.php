<?php
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
$db = App\Db::pdo();
$db->exec('CREATE TABLE IF NOT EXISTS migrations (name VARCHAR(100) PRIMARY KEY)');
if (($argv[1] ?? '') === '--pending') { // how many are waiting; changes nothing
    echo count(array_diff(array_map('basename', glob(__DIR__ . '/../migrations/*.sql')), array_column(App\Db::all('SELECT name FROM migrations'), 'name')));
    exit;
}
foreach (glob(__DIR__ . '/../migrations/*.sql') as $f) {
    $name = basename($f);
    if (App\Db::value('SELECT 1 FROM migrations WHERE name = ?', [$name])) {
        continue;
    }
    foreach (array_filter(array_map('trim', explode(";\n", file_get_contents($f) . "\n"))) as $sql) {
        $db->exec($sql);
    }
    App\Db::run('INSERT INTO migrations (name) VALUES (?)', [$name]);
    echo "applied $name\n";
}
echo "database is up to date\n";
