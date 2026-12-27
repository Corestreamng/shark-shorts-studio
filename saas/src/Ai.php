<?php
namespace App;

/** Which AI writes for a user ("ours" or their own key), the allowance, and every token spent. */
final class Ai
{
    public const PROVIDERS = [
        'anthropic' => [
            'label' => 'Claude (Anthropic)', 'keyEnv' => 'ANTHROPIC_API_KEY', 'modelEnv' => 'SCRIPT_MODEL', 'model' => 'claude-sonnet-5-6',
            'keyUrl' => 'https://platform.claude.com/settings/keys',
            'steps' => ['Sign in or create a free Anthropic developer account.', 'Open Billing and add a little credit.', 'Open API keys and choose "Create key".', 'Copy the key and paste it here.'],
        ],
        'openai' => [
            'label' => 'ChatGPT models (OpenAI)', 'keyEnv' => 'OPENAI_API_KEY', 'modelEnv' => 'OPENAI_MODEL', 'model' => 'gpt-4o-mini',
            'keyUrl' => 'https://platform.openai.com/api-keys',
            'steps' => ['Sign in or create an OpenAI developer account.', 'Open Billing and add a little credit.', 'Open API keys and choose "Create new secret key".', 'Copy the key and paste it here.'],
        ],
        'gemini' => [
            'label' => 'Gemini (Google)', 'keyEnv' => 'GEMINI_API_KEY', 'modelEnv' => 'GEMINI_MODEL', 'model' => 'gemini-flash-latest',
            'keyUrl' => 'https://aistudio.google.com/apikey',
            'steps' => ['Sign in with your Google account.', 'Choose "Create API key".', 'Copy the key and paste it here.'],
        ],
    ];

    public static function testMode(): bool
    {
        return Env::get('AI_TEST_MODE') === 'mock';
    }

    /** Typed in admin (stored encrypted), or from .env. */
    public static function ourKey(string $provider): string
    {
        return Settings::secret("ai_$provider") ?? Env::get('SERVER_' . self::PROVIDERS[$provider]['keyEnv']);
    }

    /** Everything our own key spent this calendar month, including work customers were not charged for. */
    public static function used(): int
    {
        return (int) Db::value("SELECT COALESCE(SUM(input_tokens + output_tokens), 0) FROM usage_events WHERE source = 'ours' AND created_at >= DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01')");
    }

    /** The most all customers together may spend on our key in a month. */
    public static function checkOurBudget(int $held): void
    {
        $cap = (int) Settings::get('global_monthly_cap');
        $used = self::used() + $held;
        $level = $used >= $cap ? 100 : ($used >= $cap * 0.8 ? 80 : 0);
        $mark = gmdate('Y-m') . ":$level";
        if ($level && Settings::get('cap_alerted') !== $mark) {
            Settings::set('cap_alerted', $mark);
            Mailer::alert("Our AI has used $level% of this month's cap", number_format($used) . ' of ' . number_format($cap) . ' tokens. Raise the cap in admin > AI, or new AI work stops at 100%.');
        }
        if ($used >= $cap) {
            throw new HttpError(503, 'Our AI is fully booked for this month. Your limits are not affected. You can connect your own AI in your account, or contact support.');
        }
    }

    /** Environment for one engine run. Throws a message the app can show as is. */
    public static function env(array $user): array
    {
        $own = $user['ai_mode'] === 'own';
        $provider = $own ? (string) $user['ai_provider'] : Settings::get('ai_provider');
        $p = self::PROVIDERS[$provider] ?? null;
        if (!$p) {
            throw new HttpError(503, 'The AI writer is not set up yet.');
        }
        if ($own) {
            $key = Crypto::open((string) $user['ai_key']);
            $model = $user['ai_model'] ?: $p['model'];
            if (!$key) {
                throw new HttpError(402, 'Add your AI key again in your account.');
            }
        } else {
            $key = self::ourKey($provider);
            $model = Settings::get('ai_model') ?: $p['model'];
            if (!self::testMode() && !$key) {
                throw new HttpError(503, 'Our AI is not available right now. You can connect your own in your account.');
            }
            if (Plan::of($user)['family'] === 'own') {
                throw new HttpError(402, 'Your plan uses your own AI. Connect it in your account, or switch to a plan with our AI.', ['limit' => 'ai']);
            }
        }
        return [
            'STUDIO_LLM' => self::testMode() ? 'mock' : $provider,
            $p['keyEnv'] => (string) $key,
            $p['modelEnv'] => $model,
            '_source' => $own ? 'own' : 'ours',
        ];
    }

    /** A tiny real call, so "no credit" and "wrong key" show up at setup rather than in the middle of a video. */
    public static function testKey(string $provider, string $key, string $model): void
    {
        if (self::testMode()) {
            if (!str_starts_with($key, 'test-')) {
                throw new HttpError(422, 'That key was not accepted. Copy the whole key and try again.');
            }
            return;
        }
        [$url, $headers, $body] = match ($provider) {
            'anthropic' => ['https://api.anthropic.com/v1/messages', ["x-api-key: $key", 'anthropic-version: 2023-06-01'], ['model' => $model, 'max_tokens' => 8, 'messages' => [['role' => 'user', 'content' => 'Reply OK']]]],
            'openai' => ['https://api.openai.com/v1/chat/completions', ["Authorization: Bearer $key"], ['model' => $model, 'messages' => [['role' => 'user', 'content' => 'Reply OK']]]],
            'gemini' => ['https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent', ["x-goog-api-key: $key"], ['contents' => [['parts' => [['text' => 'Reply OK']]]]]],
        };
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30, CURLOPT_HTTPHEADER => [...$headers, 'Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode($body)]);
        $res = (string) curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($status >= 200 && $status < 300) {
            return;
        }
        $why = match (true) {
            (bool) preg_match('/credit|balance|insufficient_quota|exceeded your current quota|billing/i', $res) => 'The key works, but the account has no credit. Add some under Billing, then try again.',
            $status === 401 || $status === 403 || stripos($res, 'API key not valid') !== false => 'That key was not accepted. Copy the whole key and try again.',
            $status === 404 => 'This key cannot use that model. Leave the model box empty and try again.',
            $status === 429 => 'The provider says there were too many requests. Wait a minute and try again.',
            $status === 0 => 'We could not reach the provider. Try again in a moment.',
            default => 'The provider refused the test. Check the key and your account, then try again.',
        };
        throw new HttpError(422, $why);
    }

    /** The engine appends one JSON line per model call; move them into the database. */
    public static function ingest(string $file, array $user, string $source, string $action, string $slug = '', ?int $jobId = null, bool $charged = true): void
    {
        if (!is_file($file)) {
            return;
        }
        $sum = 0;
        foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            $u = json_decode($line, true);
            if (is_array($u)) {
                $sum += self::record($user, $source, (string) $u['provider'], (string) $u['model'], (int) $u['input'], (int) $u['output'], $action, $slug, $jobId, $charged, (bool) ($u['counted'] ?? true));
            }
        }
        unlink($file);
        if ($charged && $sum) {
            Plan::settleTokens($user, $sum);
        }
    }

    /** One AI call. @return int its tokens */
    public static function record(array $user, string $source, string $provider, string $model, int $in, int $out, string $action, string $slug, ?int $jobId, bool $charged, bool $counted): int
    {
        [$in, $out] = [max(0, $in), max(0, $out)];
        Db::run(
            'INSERT INTO usage_events (user_id, source, provider, model, input_tokens, output_tokens, action, slug, job_id, plan_code, counted, charged, cost_micros) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$user['id'], $source, substr($provider, 0, 16), substr($model, 0, 80), $in, $out, substr($action, 0, 32), $slug, $jobId, Plan::of($user)['code'], (int) $counted, (int) $charged, self::cost($provider, $model, $in, $out)]
        );
        return $in + $out;
    }

    /** In millionths of a dollar. Prices are typed in admin; the longest matching model name wins, so dated versions match too. */
    public static function cost(string $provider, string $model, int $in, int $out): int
    {
        $p = Db::row("SELECT * FROM model_prices WHERE provider = ? AND ? LIKE CONCAT(REPLACE(model, '%', ''), '%') ORDER BY LENGTH(model) DESC LIMIT 1", [$provider, $model]);
        return $p ? (int) round($in * $p['input_usd'] + $out * $p['output_usd']) : 0;
    }

    public static function view(array $user): array
    {
        $l = Plan::limits($user);
        $providers = [];
        foreach (self::PROVIDERS as $id => $p) {
            $providers[] = ['id' => $id, 'label' => $p['label'], 'keyUrl' => $p['keyUrl'], 'steps' => $p['steps'], 'defaultModel' => $p['model']];
        }
        return [
            'mode' => $user['ai_mode'], 'provider' => $user['ai_provider'], 'model' => $user['ai_model'], 'hasKey' => (bool) $user['ai_key'],
            // Older app versions read these two; new ones use the plan.
            'used' => $l['tokensUsed'], 'allowance' => $l['tokens'] ?? max(1, $l['tokensUsed'] * 100),
            'offer' => ['title' => Settings::get('offer_title'), 'text' => Settings::get('offer_text')],
            'providers' => $providers,
        ];
    }

    public static function save(array $user, array $in): void
    {
        $mode = Http::str($in, 'mode', 8);
        if ($mode === 'ours') {
            $sub = Plan::subscription((int) $user['id']);
            if ($sub && Plan::of($user, $sub)['family'] === 'own') {
                throw new HttpError(409, 'Your plan uses your own AI. Choose a plan with our AI first.', ['limit' => 'ai']);
            }
            // Keeping the key would be storing a secret nobody asked us to keep.
            Db::run("UPDATE users SET ai_mode = 'ours', ai_provider = NULL, ai_model = NULL, ai_key = NULL WHERE id = ?", [$user['id']]);
            return;
        }
        $provider = Http::str($in, 'provider', 16);
        $key = Http::str($in, 'apiKey', 300);
        $model = Http::str($in, 'model', 80);
        if ($mode !== 'own' || !isset(self::PROVIDERS[$provider]) || $key === '') {
            throw new HttpError(422, 'Choose a provider and paste your key.');
        }
        if ($model !== '' && !preg_match('/^[A-Za-z0-9._:-]+$/', $model)) {
            throw new HttpError(422, 'That model name has characters we do not accept.');
        }
        Http::rateLimit('aikey:' . $user['id'], 10, 900);
        self::testKey($provider, $key, $model ?: self::PROVIDERS[$provider]['model']);
        Db::run("UPDATE users SET ai_mode = 'own', ai_provider = ?, ai_model = ?, ai_key = ? WHERE id = ?", [$provider, $model ?: null, Crypto::seal($key), $user['id']]);
    }
}
