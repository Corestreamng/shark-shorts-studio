<?php
// cron, every minute:  * * * * * php /home/USER/shorts-studio/saas/bin/worker.php >> /home/USER/shorts-studio/saas/storage/worker.log 2>&1
if (PHP_SAPI !== 'cli') {
    exit;
}
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
App\Worker::main();
