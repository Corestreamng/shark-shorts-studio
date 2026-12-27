<?php
namespace App;

use Dotenv\Dotenv;

final class Env
{
    public static function load(string $root): void
    {
        // Tests point ENV_DIR at a throwaway folder; production reads saas/.env.
        Dotenv::createImmutable(getenv('ENV_DIR') ?: $root)->safeLoad();
        // Loaded second and never overriding: the profile only fills in what .env leaves out.
        $profile = self::get('HOSTING_PROFILE', 'cpanel');
        if (!preg_match('/^[a-z]+$/', $profile) || !is_file("$root/profiles/$profile.env")) {
            throw new \RuntimeException("Unknown HOSTING_PROFILE \"$profile\". Known: cpanel, vps.");
        }
        Dotenv::createImmutable("$root/profiles", "$profile.env")->load();
        date_default_timezone_set('UTC');
    }

    public static function get(string $key, string $default = ''): string
    {
        $v = $_ENV[$key] ?? getenv($key);
        return ($v === false || $v === null || $v === '') ? $default : (string) $v;
    }

    public static function int(string $key, int $default): int
    {
        return (int) self::get($key, (string) $default);
    }

    public static function storage(string $sub = ''): string
    {
        $base = rtrim(self::get('STORAGE_PATH', dirname(__DIR__) . '/storage'), '/');
        $dir = $sub === '' ? $base : "$base/$sub";
        if (!is_dir($dir)) {
            mkdir($dir, 0700, true);
        }
        return $dir;
    }
}
