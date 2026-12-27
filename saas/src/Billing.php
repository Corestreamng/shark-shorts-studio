<?php
namespace App;

use App\Pay\Paystack;
use App\Pay\Provider;
use App\Pay\Store;

/** Buying, renewing, cancelling and refunding. Whether something is paid is decided here, only from the provider's own answer. */
final class Billing
{
    /** Web payment companies. Adding one here is all the rest of the service needs. */
    public const PROVIDERS = ['paystack' => [Paystack::class, 'Paystack']];

    /** Days a customer keeps the plan while a failed renewal is tried again, and on which days that happens. */
    private const GRACE_DAYS = 7;
    private const RETRY_AFTER = [1, 3, 5, 7];

    public static function provider(string $id, bool $live): Provider
    {
        $c = self::PROVIDERS[$id][0] ?? throw new HttpError(503, 'Payments are not set up yet.');
        return new $c($live);
    }

    public static function isLive(string $provider): bool
    {
        return Settings::get("{$provider}_mode") === 'live';
    }

    /** Currencies customers can really pay in now, as [currency => provider]. */
    public static function currencies(): array
    {
        $out = [];
        foreach (Money::CURRENCIES as $c => $_) {
            $p = Settings::get("currency_{$c}_provider");
            if (isset(self::PROVIDERS[$p]) && Settings::get("{$p}_enabled") === '1' && Settings::secret($p . '_' . Settings::get("{$p}_mode") . '_secret') !== null) {
                $out[$c] = $p;
            }
        }
        return $out;
    }

    /** What is on sale. A paid plan without a price in any open currency is not shown at all. */
    public static function catalog(): array
    {
        $open = array_keys(self::currencies());
        $prices = [];
        foreach (Db::all('SELECT * FROM prices') as $r) {
            if (in_array($r['currency'], $open, true)) {
                $prices[$r['item']][$r['item_id']][$r['period']][$r['currency']] = ['amount' => (int) $r['amount'], 'text' => Money::show((int) $r['amount'], $r['currency'])];
            }
        }
        $plans = [];
        foreach (Db::all('SELECT * FROM plans WHERE active = 1 ORDER BY family, sort, id') as $p) {
            $price = $prices['plan'][$p['id']] ?? [];
            if (!$p['is_free'] && !$price) {
                continue;
            }
            $plans[] = [
                'code' => $p['code'], 'family' => $p['family'], 'name' => $p['name'], 'blurb' => $p['blurb'], 'free' => (bool) $p['is_free'],
                'videos' => $p['videos'] === null ? null : (int) $p['videos'], 'tokens' => $p['tokens'] === null ? null : (int) $p['tokens'],
                'maxSeconds' => (int) $p['max_seconds'], 'storageMb' => (int) $p['storage_mb'], 'videoDays' => (int) $p['retention_days'], 'projects' => (int) $p['projects'],
                'watermark' => (bool) $p['watermark'], 'priority' => $p['priority'] > 0, 'prices' => $price,
            ];
        }
        $packs = [];
        foreach (Db::all('SELECT * FROM packs WHERE active = 1 ORDER BY id') as $p) {
            if ($price = $prices['pack'][$p['id']]['once'] ?? []) {
                $packs[] = ['id' => (int) $p['id'], 'name' => $p['name'], 'videos' => (int) $p['videos'], 'tokens' => (int) $p['tokens'], 'prices' => $price];
            }
        }
        return ['currencies' => $open, 'plans' => $plans, 'packs' => $packs];
    }

    /** Naira in Nigeria, dollars elsewhere, unless the customer chose. */
    public static function defaultCurrency(?array $user = null): string
    {
        $open = array_keys(self::currencies()) ?: array_keys(Money::CURRENCIES);
        $guess = $user['currency'] ?? null;
        if (!$guess) {
            $country = strtoupper((string) ($_SERVER['HTTP_CF_IPCOUNTRY'] ?? ''));
            $lang = (string) ($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '');
            $guess = $country === 'NG' || ($country === '' && preg_match('/-NG\b/i', $lang)) ? 'NGN' : ($country === '' ? Settings::get('default_currency') : 'USD');
        }
        return in_array($guess, $open, true) ? $guess : $open[0];
    }

    // ---------- buying

    public static function checkout(array $user, array $in): array
    {
        Http::rateLimit('checkout:' . $user['id'], 20, 3600);
        $currency = Http::str($in, 'currency', 3);
        $provider = self::currencies()[$currency] ?? throw new HttpError(422, 'Choose one of the currencies shown.');
        if (isset($in['pack'])) {
            return self::buyPack($user, (int) $in['pack'], $currency, $provider);
        }
        $period = Http::str($in, 'period', 5);
        $plan = Db::row('SELECT * FROM plans WHERE code = ? AND active = 1 AND is_free = 0', [Http::str($in, 'plan', 40)]);
        $price = $plan && in_array($period, ['month', 'year'], true) ? self::price('plan', (int) $plan['id'], $period, $currency) : null;
        if (!$price) {
            throw new HttpError(422, 'That plan is not on sale any more. Reload the page and choose again.');
        }
        $switch = $plan['family'] !== $user['ai_mode'];
        if ($switch && $plan['family'] === 'own' && !$user['ai_key']) {
            throw new HttpError(409, 'Connect your own AI first, then choose this plan.', ['needKey' => true]);
        }
        $coupon = self::coupon(Http::str($in, 'coupon', 30), (int) $user['id']);
        $due = $coupon ? intdiv($price * (100 - $coupon['percent_off']), 100) : $price;
        $sub = Plan::subscription((int) $user['id']);
        if ($sub && isset(Store::LABELS[$sub['provider']])) {
            throw new HttpError(409, 'You pay for your plan through ' . Store::LABELS[$sub['provider']] . '. Change or cancel it there first.');
        }
        if ($sub && $sub['status'] === 'active' && strtotime($sub['period_end'] . ' UTC') > time()) {
            if ((int) $sub['plan_id'] === (int) $plan['id'] && $sub['period'] === $period) {
                if ($sub['cancel_at_end']) {
                    self::resume($user);
                    return ['done' => true, 'message' => 'Your plan will renew again.'];
                }
                throw new HttpError(409, 'You are already on this plan.');
            }
            if ($sub['currency'] !== $currency) {
                throw new HttpError(409, 'Your plan is paid in ' . Money::CURRENCIES[$sub['currency']][1] . '. Choose that currency to switch now, or cancel and choose another when this period ends.');
            }
            if ($switch) {
                $left = self::unused($sub);
                if ($left >= $due) {
                    // Nothing paid for is lost: the change waits for the end of what they have.
                    Db::run('UPDATE subscriptions SET next_plan_id = ?, next_period = ?, cancel_at_end = 0 WHERE id = ?', [$plan['id'], $period, $sub['id']]);
                    Db::run('UPDATE users SET next_ai = ? WHERE id = ?', [$plan['family'], $user['id']]);
                    Mailer::template($user['email'], 'switch_later', ['name' => $user['name'], 'ai' => self::aiName($plan['family']), 'plan' => $plan['name'], 'date' => Plan::day($sub['period_end'])]);
                    return ['done' => true, 'message' => 'You paid for more than the new plan costs, so you keep your current plan until ' . Plan::day($sub['period_end']) . ', then move to ' . self::aiName($plan['family']) . " and {$plan['name']}."];
                }
                $due -= $left;
                $sub = null;
            }
        }
        if ($sub && $sub['status'] === 'active' && strtotime($sub['period_end'] . ' UTC') > time()) {
            $perMonth = fn (int $a, string $p) => $p === 'year' ? $a / 12 : $a;
            $current = Db::row('SELECT sort FROM plans WHERE id = ?', [$sub['plan_id']]);
            if ($plan['sort'] < $current['sort'] || ($plan['sort'] === $current['sort'] && $sub['period'] === 'year' && $period === 'month') || ($plan['sort'] === $current['sort'] && $perMonth($price, $period) < $perMonth((int) $sub['amount'], $sub['period']) && $period === $sub['period'])) {
                Db::run('UPDATE subscriptions SET next_plan_id = ?, next_period = ?, cancel_at_end = 0 WHERE id = ?', [$plan['id'], $period, $sub['id']]);
                Db::run('UPDATE users SET next_ai = NULL WHERE id = ?', [$user['id']]);
                return ['done' => true, 'message' => "You keep your current plan until " . Plan::day($sub['period_end']) . ", then move to {$plan['name']}."];
            }
            $due -= self::unused($sub);
        }
        // Providers refuse tiny charges, and a saved card is needed for the next renewal.
        $due = max($due, $currency === 'USD' ? 200 : 10000);
        $period_name = $period === 'year' ? 'yearly' : 'monthly';
        return self::open($user, $provider, $currency, $due, $price, ['kind' => 'subscribe', 'plan_id' => $plan['id'], 'period' => $period, 'coupon_id' => $coupon['id'] ?? null, 'description' => "{$plan['name']} plan, $period_name"]);
    }

    private static function buyPack(array $user, int $id, string $currency, string $provider): array
    {
        $pack = Db::row('SELECT * FROM packs WHERE id = ? AND active = 1', [$id]);
        $price = $pack ? self::price('pack', $id, 'once', $currency) : null;
        if (!$price) {
            throw new HttpError(422, 'That pack is not on sale any more. Reload the page and choose again.');
        }
        return self::open($user, $provider, $currency, $price, $price, ['kind' => 'topup', 'pack_id' => $id, 'period' => 'once', 'description' => $pack['name']]);
    }

    private static function open(array $user, string $provider, string $currency, int $due, int $full, array $row): array
    {
        $ref = 'ss-' . bin2hex(random_bytes(10));
        $live = self::isLive($provider);
        self::insert(['user_id' => $user['id'], 'email' => $user['email'], 'provider' => $provider, 'reference' => $ref, 'currency' => $currency, 'amount' => $due, 'full_amount' => $full, 'live' => (int) $live] + $row);
        Db::run('UPDATE users SET currency = ? WHERE id = ?', [$currency, $user['id']]);
        $url = self::provider($provider, $live)->checkout($ref, $due, $currency, $user['email'], rtrim(Env::get('APP_URL'), '/') . '/billing/return');
        return ['url' => $url, 'reference' => $ref, 'amount' => Money::show($due, $currency)];
    }

    private static function insert(array $row): int
    {
        Db::run('INSERT INTO payments (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
        return (int) Db::pdo()->lastInsertId();
    }

    public static function price(string $item, int $id, string $period, string $currency): ?int
    {
        $v = Db::value('SELECT amount FROM prices WHERE item = ? AND item_id = ? AND period = ? AND currency = ?', [$item, $id, $period, $currency]);
        return $v === null ? null : (int) $v;
    }

    /** Value of the days already paid for and not used yet. */
    public static function unused(array $sub): int
    {
        // What the period is worth: the money paid plus the days carried into it. A coupon is not money.
        $paid = (int) (Db::value("SELECT IF(coupon_id IS NULL, full_amount, amount) FROM payments WHERE subscription_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 1", [$sub['id']]) ?? 0);
        $start = strtotime($sub['period_start'] . ' UTC');
        $end = strtotime($sub['period_end'] . ' UTC');
        return (int) floor($paid * max(0, $end - time()) / max(1, $end - $start));
    }

    private static function coupon(string $code, int $userId): ?array
    {
        if ($code === '') {
            return null;
        }
        $c = Db::row('SELECT * FROM coupons WHERE code = ? AND active = 1 AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())', [strtoupper($code)]);
        if (!$c || ($c['max_uses'] !== null && (int) Db::value("SELECT COUNT(*) FROM payments WHERE coupon_id = ? AND status = 'paid'", [$c['id']]) >= $c['max_uses'])) {
            throw new HttpError(422, 'That code is not valid any more.');
        }
        if (Db::value("SELECT 1 FROM payments WHERE coupon_id = ? AND user_id = ? AND status = 'paid'", [$c['id'], $userId])) {
            throw new HttpError(422, 'You have already used that code.');
        }
        return $c;
    }

    // ---------- confirming

    /** Ask the provider about one payment and act on the answer. Safe to call any number of times. */
    public static function settle(string $reference): ?array
    {
        $p = Db::row('SELECT * FROM payments WHERE reference = ?', [$reference]);
        if (!$p || !isset(self::PROVIDERS[$p['provider']]) || in_array($p['status'], ['paid', 'refunding', 'refunded'], true)) {
            return $p;
        }
        return self::apply($p, self::provider($p['provider'], (bool) $p['live'])->check($reference));
    }

    private static function apply(array $p, array $r): array
    {
        $lock = 'sharkpay' . $p['id'];
        if (!(int) Db::value('SELECT GET_LOCK(?, 10)', [$lock])) {
            throw new HttpError(409, 'One moment, then try again.');
        }
        try {
            $p = Db::row('SELECT * FROM payments WHERE id = ?', [$p['id']]);
            if (in_array($p['status'], ['paid', 'refunding', 'refunded'], true) || $r['status'] === 'pending') {
                return $p;
            }
            if ($r['status'] === 'failed') {
                Db::run("UPDATE payments SET status = 'failed', error = ? WHERE id = ?", [mb_substr((string) $r['error'], 0, 300), $p['id']]);
                return Db::row('SELECT * FROM payments WHERE id = ?', [$p['id']]);
            }
            if ($r['amount'] !== (int) $p['amount'] || $r['currency'] !== $p['currency'] || $r['live'] !== (bool) $p['live']) {
                $why = "Paid {$r['currency']} {$r['amount']} but {$p['currency']} {$p['amount']} was due" . ($r['live'] !== (bool) $p['live'] ? ' (test and live mixed)' : '');
                Db::run("UPDATE payments SET status = 'failed', error = ? WHERE id = ?", [$why, $p['id']]);
                Mailer::alert('A payment did not match', "$why.\nReference {$p['reference']}, {$p['email']}. Nothing was switched on. Check it in the provider's dashboard.");
                return Db::row('SELECT * FROM payments WHERE id = ?', [$p['id']]);
            }
            Db::pdo()->beginTransaction();
            try {
                Db::run("UPDATE payments SET status = 'paid', error = NULL, paid_at = UTC_TIMESTAMP() WHERE id = ?", [$p['id']]);
                if ($p['user_id'] !== null) {
                    self::deliver($p, $r);
                }
                Db::pdo()->commit();
            } catch (\Throwable $e) {
                Db::pdo()->rollBack();
                throw $e;
            }
        } finally {
            Db::run('SELECT RELEASE_LOCK(?)', [$lock]);
        }
        $p = Db::row('SELECT * FROM payments WHERE id = ?', [$p['id']]);
        if ($p['user_id'] === null) {
            Mailer::alert('Payment from a deleted account', "Reference {$p['reference']}, {$p['email']}. Refund it in admin > Payments.");
        } else {
            Mailer::template($p['email'], 'receipt', ['item' => $p['description'], 'amount' => Money::show((int) $p['amount'], $p['currency']), 'link' => self::receiptUrl($p)]);
        }
        return $p;
    }

    private static function deliver(array $p, array $r): void
    {
        $uid = (int) $p['user_id'];
        if ($p['kind'] === 'topup') {
            $pack = Db::row('SELECT * FROM packs WHERE id = ?', [$p['pack_id']]);
            Plan::addCredits($uid, (int) $pack['tokens'], (int) $pack['videos'], "Bought: {$pack['name']} ({$p['reference']})");
            return;
        }
        $ref = $r['ref'] === null ? null : Crypto::seal($r['ref']);
        $months = $p['period'] === 'year' ? 12 : 1;
        if ($p['kind'] === 'renew') {
            $s = Db::row('SELECT * FROM subscriptions WHERE id = ?', [$p['subscription_id']]);
            if ($s && $s['status'] !== 'ended') {
                $from = strtotime($s['period_end'] . ' UTC');
                Db::run(
                    "UPDATE subscriptions SET status = 'active', plan_id = ?, period = ?, amount = ?, provider_ref = COALESCE(?, provider_ref), card = COALESCE(?, card), period_start = ?, period_end = ?, next_plan_id = NULL, next_period = NULL, attempts = 0, next_attempt_at = NULL, reminded_at = NULL WHERE id = ?",
                    [$p['plan_id'], $p['period'], $p['full_amount'], $ref, $r['card'], gmdate('Y-m-d H:i:s', $from), gmdate('Y-m-d H:i:s', Plan::addMonths($from, $months)), $s['id']]
                );
                self::syncAi($uid, "renewal {$p['reference']}");
                return;
            }
        }
        // One subscription at a time, whatever paid for it.
        Db::run("UPDATE subscriptions SET status = 'ended' WHERE user_id = ? AND status <> 'ended'", [$uid]);
        $now = time();
        Db::run(
            "INSERT INTO subscriptions (user_id, plan_id, status, provider, provider_ref, card, period, currency, amount, period_start, period_end) VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)",
            [$uid, $p['plan_id'], $p['provider'], $ref, $r['card'], $p['period'], $p['currency'], $p['full_amount'], gmdate('Y-m-d H:i:s', $now), gmdate('Y-m-d H:i:s', Plan::addMonths($now, $months))]
        );
        Db::run('UPDATE payments SET subscription_id = ? WHERE id = ?', [(int) Db::pdo()->lastInsertId(), $p['id']]);
        self::syncAi($uid, "payment {$p['reference']}");
    }

    public static function aiName(string $family): string
    {
        return $family === 'own' ? 'your own AI' : 'our AI';
    }

    /**
     * Keeps the plan and the AI in use together. Called whenever a subscription starts, renews or ends: a paid plan
     * decides the AI; without one, a change that was waiting for the end of the paid period happens now.
     */
    public static function syncAi(int $userId, string $how): void
    {
        $u = Db::row('SELECT * FROM users WHERE id = ?', [$userId]);
        if (!$u) {
            return;
        }
        $sub = Plan::subscription($userId);
        $to = $sub ? Plan::of($u, $sub)['family'] : ($u['next_ai'] ?? $u['ai_mode']);
        if ($sub && $to === $u['ai_mode']) {
            return; // a change may still be waiting
        }
        if ($to !== $u['ai_mode'] || $u['next_ai'] !== null) {
            if (Ai::apply($u, $to, $how)) {
                Mailer::template($u['email'], 'switched', ['name' => $u['name'], 'ai' => self::aiName($to), 'plan' => Plan::of(['ai_mode' => $to] + $u)['name']]);
            }
        }
    }

    /** Signed messages from the provider. Even then, the payment is looked up again rather than believed. */
    public static function webhook(string $id): void
    {
        $body = Http::body(1 << 20);
        foreach ([true, false] as $live) {
            $m = isset(self::PROVIDERS[$id]) ? self::provider($id, $live)->message($body, $_SERVER) : null;
            if (!$m) {
                continue;
            }
            Settings::set("{$id}_last_message", gmdate('Y-m-d H:i:s'));
            if ($m['type'] === 'payment') {
                self::settle($m['reference']);
            } elseif ($m['type'] === 'refund') {
                self::refunded($m['reference']);
            }
            Http::json(['ok' => true]);
            return;
        }
        throw new HttpError(401, 'Bad signature');
    }

    // ---------- changing

    public static function cancel(array $user): void
    {
        $s = Plan::subscription((int) $user['id']) ?? throw new HttpError(404, 'You do not have a paid plan.');
        if (isset(Store::LABELS[$s['provider']])) {
            throw new HttpError(409, 'Cancel this plan in ' . Store::LABELS[$s['provider']] . ', where you bought it.');
        }
        if ($s['status'] === 'past_due') {
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$s['id']]);
        } else {
            Db::run('UPDATE subscriptions SET cancel_at_end = 1, next_plan_id = NULL, next_period = NULL WHERE id = ?', [$s['id']]);
        }
        Db::run('UPDATE users SET next_ai = NULL WHERE id = ?', [$user['id']]);
        Mailer::template($user['email'], 'cancelled', ['name' => $user['name'], 'date' => Plan::day($s['status'] === 'past_due' ? gmdate('Y-m-d H:i:s') : $s['period_end'])]);
    }

    public static function resume(array $user): void
    {
        Db::run("UPDATE subscriptions SET cancel_at_end = 0, next_plan_id = NULL, next_period = NULL WHERE user_id = ? AND status = 'active'", [$user['id']]);
        Db::run('UPDATE users SET next_ai = NULL WHERE id = ?', [$user['id']]);
    }

    public static function refund(int $paymentId): void
    {
        $p = Db::row("SELECT * FROM payments WHERE id = ? AND status = 'paid'", [$paymentId]) ?? throw new HttpError(409, 'Only a paid payment can be refunded.');
        if (!isset(self::PROVIDERS[$p['provider']])) {
            throw new HttpError(409, 'Refund this one in ' . (Store::LABELS[$p['provider']] ?? $p['provider']) . '.');
        }
        // Claimed first, so two clicks cannot send the money back twice.
        if (Db::run("UPDATE payments SET status = 'refunding' WHERE id = ? AND status = 'paid'", [$paymentId])->rowCount() !== 1) {
            return;
        }
        try {
            $done = self::provider($p['provider'], (bool) $p['live'])->refund($p['reference']);
        } catch (HttpError $e) {
            Db::run("UPDATE payments SET status = 'paid', error = ? WHERE id = ?", [mb_substr($e->getMessage(), 0, 300), $paymentId]);
            throw $e;
        }
        // What was bought stops now, not when the bank finishes.
        if ($p['kind'] === 'topup' && $p['user_id'] !== null) {
            $pack = Db::row('SELECT * FROM packs WHERE id = ?', [$p['pack_id']]);
            Plan::addCredits((int) $p['user_id'], -(int) $pack['tokens'], -(int) $pack['videos'], "Refunded: {$pack['name']} ({$p['reference']})");
        } elseif ($p['subscription_id'] && (int) Db::value("SELECT MAX(id) FROM payments WHERE subscription_id = ? AND paid_at IS NOT NULL", [$p['subscription_id']]) === (int) $p['id']) {
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$p['subscription_id']]);
            self::syncAi((int) $p['user_id'], "refund {$p['reference']}");
        }
        if ($done) {
            self::refunded($p['reference']);
        }
    }

    private static function refunded(string $reference): void
    {
        if (Db::run("UPDATE payments SET status = 'refunded', refunded_at = UTC_TIMESTAMP() WHERE reference = ? AND status IN ('paid', 'refunding')", [$reference])->rowCount()) {
            $p = Db::row('SELECT * FROM payments WHERE reference = ?', [$reference]);
            Mailer::template($p['email'], 'refund', ['item' => $p['description'], 'amount' => Money::show((int) $p['amount'], $p['currency'])]);
        }
    }

    // ---------- every few minutes, from the worker

    public static function tick(): void
    {
        // Payments whose message never arrived. After a day the customer has walked away.
        foreach (Db::all("SELECT reference FROM payments WHERE status = 'pending' AND created_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE ORDER BY id LIMIT 20") as $p) {
            self::quietly(fn () => self::settle($p['reference']));
        }
        Db::run("UPDATE payments SET status = 'failed', error = 'Not finished' WHERE status = 'pending' AND created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY");
        // A key tested for a change that never happened is not ours to keep.
        Db::run("UPDATE users SET ai_provider = NULL, ai_model = NULL, ai_key = NULL, ai_key_at = NULL WHERE ai_mode = 'ours' AND next_ai IS NULL AND ai_key IS NOT NULL AND (ai_key_at IS NULL OR ai_key_at < UTC_TIMESTAMP() - INTERVAL 2 DAY)");
        foreach (Db::all("SELECT s.*, u.email, u.name FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE s.status IN ('active', 'past_due') AND s.period_end <= UTC_TIMESTAMP() + INTERVAL 3 DAY AND (s.next_attempt_at IS NULL OR s.next_attempt_at <= UTC_TIMESTAMP()) LIMIT 50") as $s) {
            self::quietly(fn () => isset(Store::LABELS[$s['provider']]) ? self::refreshStore($s) : self::renew($s));
        }
    }

    private static function quietly(callable $f): void
    {
        try {
            $f();
        } catch (\Throwable $e) {
            error_log('billing: ' . $e->getMessage());
        }
    }

    private static function renew(array $s): void
    {
        $end = strtotime($s['period_end'] . ' UTC');
        $plan = Db::row('SELECT * FROM plans WHERE id = ?', [$s['next_plan_id'] ?? $s['plan_id']]);
        $period = $s['next_period'] ?? $s['period'];
        $amount = $s['next_plan_id'] ? self::price('plan', (int) $plan['id'], $period, $s['currency']) : (int) $s['amount'];
        $canCharge = $s['provider_ref'] !== null;
        if ($end > time()) {
            // Paid by transfer: there is no card to charge, so ask in good time.
            if (!$canCharge && !$s['cancel_at_end'] && $s['reminded_at'] === null) {
                Db::run('UPDATE subscriptions SET reminded_at = UTC_TIMESTAMP() WHERE id = ?', [$s['id']]);
                Mailer::template($s['email'], 'renew_by_hand', ['name' => $s['name'], 'plan' => $plan['name'], 'date' => Plan::day($s['period_end'])]);
            }
            return;
        }
        // A change of AI that waited, with no card to charge for the new plan: they get the free plan of the new AI.
        $byHand = !$canCharge && $s['next_plan_id'] !== null && Db::value('SELECT next_ai FROM users WHERE id = ?', [$s['user_id']]) !== null;
        if ($s['cancel_at_end'] || $amount === null || $byHand) {
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$s['id']]);
            self::syncAi((int) $s['user_id'], 'the paid period ended');
            Mailer::template($s['email'], 'ended', ['name' => $s['name'], 'plan' => $plan['name']]);
            return;
        }
        if ($s['attempts'] > 0 && time() > $end + self::GRACE_DAYS * 86400) {
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$s['id']]);
            Mailer::template($s['email'], 'ended', ['name' => $s['name'], 'plan' => $plan['name']]);
            return;
        }
        // Booked before charging: if this process dies half way, the card is not charged again a minute later.
        $wait = self::RETRY_AFTER[min((int) $s['attempts'], count(self::RETRY_AFTER) - 1)];
        $booked = Db::run("UPDATE subscriptions SET status = 'past_due', attempts = attempts + 1, next_attempt_at = ? WHERE id = ? AND attempts = ?", [gmdate('Y-m-d H:i:s', max(time() + 3600, $end + $wait * 86400 + 60)), $s['id'], $s['attempts']])->rowCount();
        if ($booked !== 1) {
            return;
        }
        $old = Db::row("SELECT * FROM payments WHERE subscription_id = ? AND kind = 'renew' AND status = 'pending' ORDER BY id DESC LIMIT 1", [$s['id']]);
        if ($old && self::settle($old['reference'])['status'] !== 'failed') {
            return; // paid after all, or the bank is still deciding
        }
        if ($canCharge) {
            $live = (bool) Db::value('SELECT live FROM payments WHERE subscription_id = ? ORDER BY id DESC LIMIT 1', [$s['id']]);
            $ref = 'ss-' . bin2hex(random_bytes(10));
            $id = self::insert(['user_id' => $s['user_id'], 'email' => $s['email'], 'subscription_id' => $s['id'], 'provider' => $s['provider'], 'reference' => $ref, 'kind' => 'renew', 'plan_id' => $plan['id'], 'period' => $period,
                'description' => "{$plan['name']} plan, " . ($period === 'year' ? 'yearly' : 'monthly'), 'currency' => $s['currency'], 'amount' => $amount, 'full_amount' => $amount, 'live' => (int) $live]);
            $r = self::provider($s['provider'], $live)->charge((string) Crypto::open($s['provider_ref']), $ref, $amount, $s['currency'], $s['email']);
            if (self::apply(Db::row('SELECT * FROM payments WHERE id = ?', [$id]), $r)['status'] !== 'failed') {
                return;
            }
        }
        Mailer::template($s['email'], 'renew_failed', ['name' => $s['name'], 'plan' => $plan['name'], 'date' => Plan::day(gmdate('Y-m-d H:i:s', $end + self::GRACE_DAYS * 86400))]);
    }

    // ---------- Google Play and App Store

    public static function storePurchase(array $user, array $in): void
    {
        $store = Http::str($in, 'store', 10);
        $ref = Http::str($in, 'purchase', 500);
        if (!Store::enabled($store) || $ref === '') {
            throw new HttpError(503, 'Buying in the app is not switched on.');
        }
        Http::rateLimit('store:' . $user['id'], 30, 3600);
        $r = Store::check($store, $ref) ?? throw new HttpError(422, 'The store says this purchase is not active.');
        // An unlabelled purchase could belong to anyone, so it is refused as well.
        if (!hash_equals(Store::accountId((int) $user['id']), strtolower($r['account']))) {
            throw new HttpError(409, 'This purchase belongs to another account.');
        }
        $item = Db::row('SELECT * FROM store_products WHERE store = ? AND product_id = ?', [$store, $r['product']]) ?? throw new HttpError(422, 'We do not know this product. Contact support and we will sort it out.');
        $s = Plan::subscription((int) $user['id']);
        if ($s && !isset(Store::LABELS[$s['provider']])) {
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$s['id']]);
            $s = null;
        }
        if ($s && $s['provider'] === $store) {
            self::storeDates((int) $s['id'], $item, $r);
            self::syncAi((int) $user['id'], "$store purchase");
            return;
        }
        Db::run("UPDATE subscriptions SET status = 'ended' WHERE user_id = ? AND status <> 'ended'", [$user['id']]);
        Db::run("INSERT INTO subscriptions (user_id, plan_id, status, provider, provider_ref, period, currency, amount, period_start, period_end, cancel_at_end) VALUES (?, ?, 'active', ?, ?, ?, 'USD', 0, UTC_TIMESTAMP(), ?, ?)",
            [$user['id'], $item['plan_id'], $store, Crypto::seal($r['ref']), $item['period'], gmdate('Y-m-d H:i:s', $r['until']), (int) !$r['renews']]);
        self::syncAi((int) $user['id'], "$store purchase");
    }

    private static function storeDates(int $subId, array $item, array $r): void
    {
        Db::run(
            "UPDATE subscriptions SET plan_id = ?, period = ?, provider_ref = ?, status = 'active', cancel_at_end = ?, period_start = IF(period_end < ?, period_end, period_start), period_end = ?, next_attempt_at = NULL WHERE id = ?",
            [$item['plan_id'], $item['period'], Crypto::seal($r['ref']), (int) !$r['renews'], gmdate('Y-m-d H:i:s', $r['until'] - 86400), gmdate('Y-m-d H:i:s', $r['until']), $subId]
        );
    }

    private static function refreshStore(array $s): void
    {
        if (strtotime($s['period_end'] . ' UTC') > time()) {
            return;
        }
        Db::run('UPDATE subscriptions SET next_attempt_at = UTC_TIMESTAMP() + INTERVAL 1 HOUR WHERE id = ?', [$s['id']]);
        $r = Store::check($s['provider'], (string) Crypto::open((string) $s['provider_ref']));
        $item = $r ? Db::row('SELECT * FROM store_products WHERE store = ? AND product_id = ?', [$s['provider'], $r['product']]) : null;
        if ($item) {
            self::storeDates((int) $s['id'], $item, $r);
        } else {
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$s['id']]);
        }
        self::syncAi((int) $s['user_id'], "{$s['provider']} said so");
    }

    // ---------- receipts

    public static function receiptUrl(array $p): string
    {
        return rtrim(Env::get('APP_URL'), '/') . "/receipt/{$p['reference']}?k=" . self::receiptKey($p['reference']);
    }

    public static function receiptKey(string $reference): string
    {
        return substr(Crypto::b64url(hash_hmac('sha256', "receipt:$reference", Env::get('APP_KEY'), true)), 0, 24);
    }

    public static function receipts(int $userId): array
    {
        return self::receiptPage($userId)['receipts'];
    }

    /** Receipts, newest first: a page of them, searched by what was bought or its reference. */
    public static function receiptPage(int $userId, array $in = []): array
    {
        [$page, $per] = isset($in['page']) ? Account::page($in) : [1, 60];
        $where = "user_id = ? AND status IN ('paid', 'refunding', 'refunded')";
        $args = [$userId];
        if (is_string($in['q'] ?? null) && ($q = mb_substr(trim($in['q']), 0, 100)) !== '') {
            $like = '%' . addcslashes($q, '%_\\') . '%';
            $where .= ' AND (description LIKE ? OR reference LIKE ?)';
            array_push($args, $like, $like);
        }
        $total = (int) Db::value("SELECT COUNT(*) FROM payments WHERE $where", $args);
        $rows = Db::all("SELECT * FROM payments WHERE $where ORDER BY id DESC LIMIT $per OFFSET " . ($page - 1) * $per, $args);
        return ['receipts' => array_map(fn ($p) => [
            'date' => str_replace(' ', 'T', $p['paid_at']) . 'Z', 'item' => $p['description'], 'amount' => Money::show((int) $p['amount'], $p['currency']),
            'status' => $p['status'] === 'paid' ? 'Paid' : 'Refunded', 'url' => self::receiptUrl($p),
        ], $rows), 'total' => $total, 'page' => $page, 'per' => $per];
    }
}
