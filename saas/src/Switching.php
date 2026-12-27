<?php
namespace App;

/**
 * Moving between "our AI" and "your own AI". The customer makes one choice and the plan and the AI change together.
 * quote() says in plain words what would happen; start() does it. Money is handled by Billing, the key by Ai.
 */
final class Switching
{
    public static function quote(array $user, array $in): array
    {
        [$to, $plan, $period, $currency, $sub] = self::read($user, $in);
        $from = Plan::of($user);
        $now = $plan === null;
        $points = [];
        $due = null;
        $when = 'now';
        $left = $sub && $sub['status'] === 'active' && strtotime($sub['period_end'] . ' UTC') > time();
        if ($sub) {
            $points[] = $sub['provider'] === 'gift' ? "The {$from['name']} plan we gave you ends." : "Your {$from['name']} plan with " . Billing::aiName($from['family']) . ' ends.';
        }
        $new = $plan ?? Plan::of(['id' => 0, 'ai_mode' => $to]);
        $points[] = "You move to the {$new['name']} plan with " . Billing::aiName($to) . ': ' . self::limits($new) . '.';
        if ($plan === null) {
            if ($left) {
                $when = 'later';
                $points[] = 'You already paid until ' . Plan::day($sub['period_end']) . ', so the change happens then. You will not be charged again.';
            } else {
                $points[] = 'There is nothing to pay. The videos you made this month still count.';
            }
        } else {
            if ($sub && $sub['currency'] !== $currency && $left && $sub['provider'] !== 'gift') {
                throw new HttpError(409, 'Your plan is paid in ' . Money::CURRENCIES[$sub['currency']][1] . '. Choose that currency to change now, or cancel and choose another when this period ends.');
            }
            $price = Billing::price('plan', (int) $plan['id'], $period, $currency) ?? throw new HttpError(422, 'That plan is not on sale any more. Reload the page and choose again.');
            $credit = $left ? Billing::unused($sub) : 0;
            if ($credit >= $price) {
                $when = 'later';
                $points[] = 'You paid for more than the new plan costs, so the change happens on ' . Plan::day($sub['period_end']) . '. Nothing to pay today.';
            } else {
                $when = 'payment';
                $due = Money::show(max($price - $credit, $currency === 'USD' ? 200 : 10000), $currency);
                if ($credit > 0) {
                    $points[] = 'The days you have not used are worth ' . Money::show($credit, $currency) . ', which comes off the price.';
                }
                $points[] = "You pay $due today, then " . Money::show($price, $currency) . ($period === 'year' ? ' a year.' : ' a month.');
                $points[] = 'The change happens when your payment goes through. If it does not, nothing changes.';
            }
        }
        $points[] = $to === 'own'
            ? 'Your AI company bills you for the writing. We keep your key encrypted and use it only for your work.'
            : ($user['ai_key'] ? 'Your saved AI key is deleted when the change happens.' : 'There is nothing to set up.');
        $extra = Db::row('SELECT credit_tokens, credit_videos FROM users WHERE id = ?', [$user['id']]);
        if ($extra['credit_tokens'] > 0 || $extra['credit_videos'] > 0) {
            $points[] = 'Extra AI writing and videos you bought stay yours.';
        }
        if (Db::value("SELECT 1 FROM jobs WHERE user_id = ? AND state IN ('queued','running')", [$user['id']])) {
            $points[] = 'The video being made now finishes with the AI it started with.';
        }
        $points[] = 'Your videos, scripts and settings stay.';
        return [
            'to' => $to, 'title' => 'Change to ' . Billing::aiName($to), 'points' => $points, 'when' => $when, 'due' => $due,
            'needsKey' => $to === 'own' && !$user['ai_key'],
            'button' => match ($when) { 'payment' => "Pay $due and change", 'later' => 'Set the change', default => 'Change now' },
        ];
    }

    public static function start(array $user, array $in): array
    {
        [$to, $plan, , , $sub] = self::read($user, $in);
        if ($to === 'own') {
            if (Http::str($in, 'apiKey', 300) !== '') {
                Ai::connect($user, $in); // tested before anything about the plan changes
            } elseif (!$user['ai_key']) {
                throw new HttpError(422, 'Connect your own AI first.', ['needKey' => true]);
            }
            $user = Db::row('SELECT * FROM users WHERE id = ?', [$user['id']]) + $user;
        }
        if ($plan !== null) {
            return Billing::checkout($user, ['plan' => $plan['code']] + $in);
        }
        if ($sub && $sub['status'] === 'active' && strtotime($sub['period_end'] . ' UTC') > time()) {
            Db::run('UPDATE subscriptions SET cancel_at_end = 1, next_plan_id = NULL, next_period = NULL WHERE id = ?', [$sub['id']]);
            Db::run('UPDATE users SET next_ai = ? WHERE id = ?', [$to, $user['id']]);
            Mailer::template($user['email'], 'switch_later', ['name' => $user['name'], 'ai' => Billing::aiName($to), 'plan' => Plan::of(['id' => 0, 'ai_mode' => $to])['name'], 'date' => Plan::day($sub['period_end'])]);
            return ['done' => true, 'message' => 'Set. You keep your current plan until ' . Plan::day($sub['period_end']) . ', then move to ' . Billing::aiName($to) . '.'];
        }
        if ($sub) { // overdue: nothing paid is left
            Db::run("UPDATE subscriptions SET status = 'ended' WHERE id = ?", [$sub['id']]);
        }
        Ai::apply($user, $to, 'chosen by the customer');
        $name = Plan::of(['ai_mode' => $to] + $user)['name'];
        Mailer::template($user['email'], 'switched', ['name' => $user['name'], 'ai' => Billing::aiName($to), 'plan' => $name]);
        return ['done' => true, 'message' => 'Done. You now use ' . Billing::aiName($to) . '.'];
    }

    /** @return array{0:string, 1:?array, 2:string, 3:string, 4:?array} to, paid plan (null = free), period, currency, subscription */
    private static function read(array $user, array $in): array
    {
        $to = Http::str($in, 'to', 8);
        if (!in_array($to, ['ours', 'own'], true)) {
            throw new HttpError(422, 'Choose our AI or your own.');
        }
        if ($to === $user['ai_mode']) {
            throw new HttpError(409, 'You already use ' . Billing::aiName($to) . '.');
        }
        $sub = Plan::subscription((int) $user['id']);
        if ($sub && isset(Pay\Store::LABELS[$sub['provider']])) {
            $store = Pay\Store::LABELS[$sub['provider']];
            throw new HttpError(409, "You pay for your plan through $store. Cancel it there first, then change.");
        }
        $code = Http::str($in, 'plan', 40);
        $plan = $code === '' ? null : Db::row('SELECT * FROM plans WHERE code = ? AND family = ? AND active = 1', [$code, $to]);
        if ($code !== '' && !$plan) {
            throw new HttpError(422, 'That plan is not on sale any more. Reload the page and choose again.');
        }
        return [$to, $plan && !$plan['is_free'] ? $plan : null, Http::str($in, 'period', 5) === 'year' ? 'year' : 'month', Http::str($in, 'currency', 3) ?: Billing::defaultCurrency($user), $sub];
    }

    private static function limits(array $p): string
    {
        $videos = $p['videos'] === null ? 'as many videos as you like' : "{$p['videos']} videos a month";
        $long = (int) $p['max_seconds'];
        $minutes = rtrim(rtrim(number_format($long / 60, 1), '0'), '.');
        $length = $long >= 60 ? "up to $minutes " . ($long === 60 ? 'minute' : 'minutes') . ' each' : "up to $long seconds each";
        $ai = $p['family'] === 'own' ? 'no limit from us on AI writing' : 'AI writing included';
        return "$videos, $length, $ai";
    }
}
