<?php
namespace App;

/**
 * The curated video styles offered on the home page and inside the app.
 * Uses Settings::hidden_looks (app visibility) and Settings::home_looks / home_looks_meta (home & examples showcase).
 */
final class Styles
{
    public const SLUG = '/^[a-z0-9][a-z0-9-]{0,80}$/';

    /** @return string[] style ids hidden from customers in the app */
    public static function hidden(): array
    {
        return array_values(array_filter(array_map('trim', explode(',', Settings::get('hidden_looks')))));
    }

    /** @return string[] style ids chosen for the home page and /examples (empty means Site::CLIPS defaults) */
    public static function homeIds(): array
    {
        $raw = array_values(array_filter(array_map('trim', explode(',', Settings::get('home_looks')))));
        return array_values(array_unique(array_filter($raw, fn ($id) => preg_match(self::SLUG, $id) === 1)));
    }

    /** @return array<string, array{0: string, 1: string}> cached [label, blurb] for home styles so home never spawns Node */
    public static function homeMeta(): array
    {
        $raw = json_decode(Settings::get('home_looks_meta'), true);
        if (!is_array($raw)) {
            return [];
        }
        $out = [];
        foreach ($raw as $id => $pair) {
            if (is_string($id) && preg_match(self::SLUG, $id) === 1 && is_array($pair) && count($pair) >= 2) {
                $out[$id] = [(string) $pair[0], (string) $pair[1]];
            }
        }
        return $out;
    }

    /** Fetch the curated catalog from the engine (server-level, sanitized). */
    public static function catalog(): array
    {
        return Voices::json('/api/catalog');
    }

    /** Human-readable engine label matching the app. */
    public static function engineLabel(array $style): string
    {
        if (!empty($style['explainerExample'])) {
            return 'Film';
        }
        $engine = (string) (($style['catalog']['engine'] ?? '') ?: ($style['graphics'] ?? ''));
        return $engine === 'code' ? 'SharkFrames' : 'Pictures';
    }

    /** Static bundled clip path when present under saas/public/site/clips/. */
    public static function staticClipPath(string $id, string $kind): ?string
    {
        if (preg_match(self::SLUG, $id) !== 1 || !in_array($kind, ['poster', 'preview'], true)) {
            return null;
        }
        $ext = $kind === 'poster' ? 'webp' : 'mp4';
        $file = dirname(__DIR__) . "/public/site/clips/$id.$ext";
        return is_file($file) ? $file : null;
    }

    /** Stream a style's poster or preview clip from bundled site clips or the engine. */
    public static function media(string $id, string $kind): void
    {
        if (preg_match(self::SLUG, $id) !== 1 || !in_array($kind, ['poster', 'preview'], true)) {
            throw new HttpError(404, 'Not found');
        }
        $static = self::staticClipPath($id, $kind);
        if ($static !== null) {
            Respond::file($static, $kind === 'poster' ? 'image/webp' : 'video/mp4', null);
            return;
        }
        $r = Voices::ask('GET', "/api/styles/$id/$kind");
        if ($r['status'] !== 200) {
            @unlink($r['body']);
            throw new HttpError(404, 'Not found');
        }
        Respond::relay($r, Engine::userDir(0));
    }
}
