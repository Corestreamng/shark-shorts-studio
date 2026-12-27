<?php
namespace App;

/** Values the admin edits in the dashboard: the offering, the shared AI writer and the site content. */
final class Settings
{
    public const DEFAULTS = [
        'signups_open' => '0',
        'free_allowance' => '200000',
        'global_monthly_cap' => '5000000',
        'ai_provider' => 'anthropic',
        'ai_model' => 'claude-sonnet-5-6',
        'offer_title' => 'Use our AI',
        'offer_text' => 'Nothing to set up. A free monthly allowance writes your scripts and helps you edit them.',
        'intro_text' => 'Turn one idea into a narrated vertical video.',
        'sample_video_url' => '',
        'announcement' => '',
        'privacy' => '',
        'terms' => '',
        'hidden_looks' => '',
    ];

    public static function get(string $k): string
    {
        return (string) (Db::value('SELECT v FROM settings WHERE k = ?', [$k]) ?? self::DEFAULTS[$k] ?? '');
    }

    public static function set(string $k, string $v): void
    {
        Db::run('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [$k, $v]);
    }
}
