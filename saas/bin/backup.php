<?php
// A copy of the whole database:  php bin/backup.php FILE.sql.gz     Prints how many rows each table has.
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
$file = $argv[1] ?? App\Env::storage('backups') . '/manual-' . gmdate('Ymd-His') . '.sql.gz';
echo json_encode(['file' => $file, 'rows' => App\Backup::dump($file)]), "\n";
