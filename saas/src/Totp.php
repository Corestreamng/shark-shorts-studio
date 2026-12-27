<?php
namespace App;

/** Six-digit codes from an authenticator app (RFC 6238), for the admin area. */
final class Totp
{
    private const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public static function secret(): string
    {
        return implode('', array_map(fn () => self::ABC[random_int(0, 31)], range(1, 32)));
    }

    public static function code(string $secret, int $step): string
    {
        $bits = implode('', array_map(fn ($c) => str_pad(decbin((int) strpos(self::ABC, $c)), 5, '0', STR_PAD_LEFT), str_split($secret)));
        $key = implode('', array_map(fn ($b) => chr(bindec($b)), str_split(substr($bits, 0, intdiv(strlen($bits), 8) * 8), 8)));
        $h = hash_hmac('sha1', pack('J', $step), $key, true);
        $n = unpack('N', substr($h, ord($h[19]) & 15, 4))[1] & 0x7fffffff;
        return str_pad((string) ($n % 1000000), 6, '0', STR_PAD_LEFT);
    }

    /** @return ?int the time step that matched (store it: a code works once), or null */
    public static function check(string $secret, string $code, int $after): ?int
    {
        $code = preg_replace('/\D/', '', $code);
        for ($s = intdiv(time(), 30) - 1; $s <= intdiv(time(), 30) + 1; $s++) {
            if ($s > $after && hash_equals(self::code($secret, $s), $code)) {
                return $s;
            }
        }
        return null;
    }
}
