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

    /** The AI a job was started with, so a switch made while it waits or runs does not change it half way. */
    public static function snapshot(array $user): string
    {
        return Crypto::seal(json_encode(array_intersect_key($user, ['ai_mode' => 1, 'ai_provider' => 1, 'ai_model' => 1, 'ai_key' => 1])));
    }

    /** Environment for one engine run. Throws a message the app can show as is. */
    public static function env(array $user, ?string $snapshot = null): array
    {
        $kept = $snapshot === null ? null : json_decode((string) Crypto::open($snapshot), true);
        $user = ($kept ?: []) + $user;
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
                throw new HttpError(402, 'Add your AI key again in Settings, under AI and plan.');
            }
        } else {
            $key = self::ourKey($provider);
            $model = Settings::get('ai_model') ?: $p['model'];
            if (!self::testMode() && !$key) {
                throw new HttpError(503, 'Our AI is not available right now. You can connect your own in your account.');
            }
            if (!$kept && Plan::of($user)['family'] === 'own') {
                throw new HttpError(402, 'Your plan uses your own AI. Connect it in Settings, under AI and plan, or switch to a plan with our AI.', ['limit' => 'ai']);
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
            'keyError' => $user['ai_mode'] === 'own' ? $user['ai_key_error'] : null, 'keyCheckedAt' => $user['ai_key_at'] ? str_replace(' ', 'T', $user['ai_key_at']) . 'Z' : null,
            // Older app versions read these two; new ones use the plan.
            'used' => $l['tokensUsed'], 'allowance' => $l['tokens'] ?? max(1, $l['tokensUsed'] * 100),
            'offer' => ['title' => Settings::get('offer_title'), 'text' => Settings::get('offer_text')],
            'providers' => $providers,
        ];
    }

    /** Connect, change or remove their own AI. Moving between "our AI" and "own AI" always goes with the plan. */
    public static function save(array $user, array $in): void
    {
        $mode = Http::str($in, 'mode', 8);
        if ($mode === 'test') { // "Check it now" for the saved key
            self::check($user);
            return;
        }
        if ($mode !== 'own' && $mode !== 'ours') {
            throw new HttpError(422, 'Choose a provider and paste your key.');
        }
        if ($mode === 'own' && $user['ai_mode'] === 'own' && Http::str($in, 'apiKey', 300) === '' && $user['ai_key']) { // only the model
            $model = self::cleanModel(Http::str($in, 'model', 80));
            self::test($user, (string) $user['ai_provider'], (string) Crypto::open((string) $user['ai_key']), $model);
            Db::run('UPDATE users SET ai_model = ? WHERE id = ?', [$model ?: null, $user['id']]);
            return;
        }
        if ($mode !== $user['ai_mode']) {
            $sub = Plan::subscription((int) $user['id']);
            if ($sub && Plan::of($user, $sub)['family'] !== $mode) {
                throw new HttpError(409, $mode === 'own' ? 'Your plan uses our AI. Choose "Use my own AI" to change the plan and the AI together.' : 'Your plan uses your own AI. Choose "Use our AI" to change the plan and the AI together.', ['switch' => $mode]);
            }
        }
        if ($mode === 'ours') {
            self::apply($user, 'ours', 'chosen in the account');
            return;
        }
        self::connect($user, $in);
        self::apply($user, 'own', 'chosen in the account');
    }

    private static function cleanModel(string $model): string
    {
        if ($model !== '' && !preg_match('/^[A-Za-z0-9._:-]+$/', $model)) {
            throw new HttpError(422, 'That model name has characters we do not accept.');
        }
        return $model;
    }

    /** Test a key and keep it (encrypted). Which AI writes is not changed here. */
    public static function connect(array $user, array $in): void
    {
        $provider = Http::str($in, 'provider', 16);
        $key = Http::str($in, 'apiKey', 300);
        $model = self::cleanModel(Http::str($in, 'model', 80));
        if (!isset(self::PROVIDERS[$provider]) || $key === '') {
            throw new HttpError(422, 'Choose a provider and paste your key.');
        }
        self::test($user, $provider, $key, $model);
        Db::run('UPDATE users SET ai_provider = ?, ai_model = ?, ai_key = ?, ai_key_error = NULL, ai_key_at = UTC_TIMESTAMP() WHERE id = ?', [$provider, $model ?: null, Crypto::seal($key), $user['id']]);
    }

    private static function test(array $user, string $provider, string $key, string $model): void
    {
        Http::rateLimit('aikey:' . $user['id'], 10, 900);
        self::testKey($provider, $key, $model ?: self::PROVIDERS[$provider]['model']);
    }

    private static function check(array $user): void
    {
        $key = $user['ai_key'] ? Crypto::open($user['ai_key']) : null;
        if (!$key) {
            throw new HttpError(422, 'There is no key saved yet.');
        }
        try {
            self::test($user, (string) $user['ai_provider'], $key, (string) $user['ai_model']);
        } catch (HttpError $e) {
            if ($e->status === 422) {
                self::keyState((int) $user['id'], $e->getMessage());
            }
            throw $e;
        }
        self::keyState((int) $user['id'], null);
    }

    /** What their own AI last said, so the app can show "Fix my key" instead of failing again and again. */
    public static function keyState(int $userId, ?string $error): void
    {
        Db::run('UPDATE users SET ai_key_error = ?, ai_key_at = UTC_TIMESTAMP() WHERE id = ? AND ai_key IS NOT NULL', [$error === null ? null : mb_substr($error, 0, 300), $userId]);
    }

    /**
     * The one place that changes which AI writes. Moving to ours deletes the key: keeping it would be storing a
     * secret nobody asked us to keep.
     */
    public static function apply(array $user, string $to, string $how): bool
    {
        $id = (int) $user['id'];
        $from = (string) Db::value('SELECT ai_mode FROM users WHERE id = ?', [$id]);
        if ($to === 'ours') {
            Db::run("UPDATE users SET ai_mode = 'ours', next_ai = NULL, ai_provider = NULL, ai_model = NULL, ai_key = NULL, ai_key_error = NULL, ai_key_at = NULL WHERE id = ?", [$id]);
        } else {
            Db::run("UPDATE users SET ai_mode = 'own', next_ai = NULL WHERE id = ?", [$id]);
        }
        if ($from === $to || $from === '') {
            return false;
        }
        $plan = Plan::of(['id' => $id, 'ai_mode' => $to]);
        Db::run('INSERT INTO ai_switches (user_id, from_ai, to_ai, plan_code, how) VALUES (?, ?, ?, ?, ?)', [$id, $from, $to, $plan['code'], mb_substr($how, 0, 190)]);
        return true;
    }
}
