<?php
namespace App;

/** Amounts are whole kobo or cents everywhere; only this class turns them into text. */
final class Money
{
    public const CURRENCIES = ['NGN' => ['₦', 'Nigerian naira'], 'USD' => ['$', 'US dollars']];

    public static function show(int $minor, string $currency): string
    {
        return (self::CURRENCIES[$currency][0] ?? "$currency ") . number_format($minor / 100, $minor % 100 ? 2 : 0);
    }

    /** "4,500.50" to 450050. Null when it is not an amount. */
    public static function parse(string $s): ?int
    {
        $s = str_replace([',', ' '], '', trim($s));
        return preg_match('/^\d{1,8}(\.\d{1,2})?$/', $s) ? (int) round((float) $s * 100) : null;
    }
}
