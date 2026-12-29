<?php
namespace App;

/** Values the admin edits in the dashboard: the offering, the shared AI writer and the site content. */
final class Settings
{
    public const DEFAULTS = [
        'signups_open' => '1',
        'approval_needed' => '1',
        'alert_email' => '',
        'global_monthly_cap' => '5000000',
        'ai_provider' => 'anthropic',
        'ai_model' => 'claude-sonnet-5-6',
        'offer_title' => 'Use our AI',
        'offer_text' => 'Nothing to set up. A free monthly allowance writes your scripts and helps you edit them.',
        'intro_text' => 'Turn one idea into a narrated vertical video.',
        'sample_video_url' => '',
        'android_apk_url' => 'https://github.com/Corestreamng/shark-shorts-studio/releases/latest',
        'desktop_downloads_url' => 'https://github.com/Corestreamng/shark-shorts-studio/releases/latest',
        'ios_app_url' => '',
        'announcement' => '',
        'privacy' => '',
        'terms' => '',
        'hidden_looks' => '',
        'home_looks' => '',
        'home_looks_meta' => '',
        'hidden_voices' => '',
        'voice_task' => '',
        'refunds' => '',
        'support_email' => '',
        'faq' => '',
        'default_currency' => 'USD',
        'paystack_enabled' => '0', 'paystack_mode' => 'test', 'paystack_methods' => 'card,bank_transfer,ussd', 'paystack_last_message' => '',
        'currency_NGN_provider' => 'paystack', 'currency_USD_provider' => 'paystack',
        'google_enabled' => '0', 'google_package' => '',
        'apple_enabled' => '0', 'apple_bundle' => '', 'apple_issuer' => '', 'apple_key_id' => '',
        'min_app_version' => '', 'worker_seen' => '',
    ];

    public static function get(string $k): string
    {
        return (string) (Db::value('SELECT v FROM settings WHERE k = ?', [$k]) ?? self::DEFAULTS[$k] ?? '');
    }

    /** Keys typed in admin: stored encrypted, readable only by the code that uses them. Null when not set. */
    public static function secret(string $k): ?string
    {
        $v = self::get("secret_$k");
        return $v === '' ? null : Crypto::open($v);
    }

    public static function setSecret(string $k, string $v): void
    {
        self::set("secret_$k", $v === '' ? '' : Crypto::seal($v));
    }

    public static function set(string $k, string $v): void
    {
        Db::run('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [$k, $v]);
    }
}
