<?php
// Puts a copy back. This REPLACES everything in the database:  php bin/restore.php FILE.sql.gz --replace-everything
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
if (!is_file($argv[1] ?? '') || ($argv[2] ?? '') !== '--replace-everything') {
    fwrite(STDERR, "This deletes what is in the database now and puts the copy in its place.\nphp bin/restore.php FILE.sql.gz --replace-everything\n");
    exit(1);
}
echo json_encode(['rows' => App\Backup::restore($argv[1])]), "\n";
