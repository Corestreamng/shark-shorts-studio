<?php
// Local testing with `php -S`: let it serve real files itself, as Apache does.
if (PHP_SAPI === 'cli-server') {
    $f = __DIR__ . parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    if (is_file($f) && !str_ends_with($f, '.php')) {
        return false;
    }
    if (is_file(rtrim($f, '/') . '/index.html')) {
        header('Content-Type: text/html');
        readfile(rtrim($f, '/') . '/index.html');
        return true;
    }
}
require __DIR__ . '/../vendor/autoload.php';
App\Env::load(dirname(__DIR__));
App\App::run();
