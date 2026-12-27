<?php
/** A website with example customers and payments, to look at:  saas/tests/run.sh demo   (prints the address; stops after DEMO_MINUTES, default 10) */
require __DIR__ . '/setup.php';
$A = signup('admin@example.com');
exec(PHP_BINARY . " $root/bin/make-admin.php admin@example.com");
foreach (['ngozi', 'liam', 'amara', 'tunde'] as $i => $n) {
    signup("$n@example.com");
}
req('POST', '/auth/register', ['email' => 'new@elsewhere.test', 'name' => 'Kemi', 'password' => 'correct horse battery']);
req('POST', '/auth/verify', form: ['token' => mail_link('new@elsewhere.test', 'verify')]);
$pdo->exec("UPDATE plans SET active = 1; UPDATE packs SET active = 1");
$pdo->exec("INSERT INTO prices (item, item_id, period, currency, amount) SELECT 'plan', id, 'month', 'NGN', sort * 450000 FROM plans WHERE is_free = 0 UNION ALL SELECT 'plan', id, 'month', 'USD', sort * 450 FROM plans WHERE is_free = 0 UNION ALL SELECT 'plan', id, 'year', 'USD', sort * 4500 FROM plans WHERE is_free = 0 UNION ALL SELECT 'pack', id, 'once', 'USD', 400 FROM packs");
php("App\\Settings::setSecret('paystack_test_secret', 'sk_test_x'); App\\Settings::set('paystack_enabled', '1'); App\\Settings::set('worker_seen', gmdate('Y-m-d H:i:s'));");
$pdo->exec("INSERT INTO subscriptions (user_id, plan_id, status, provider, period, currency, amount, period_start, period_end) SELECT 2, id, 'active', 'paystack', 'month', 'USD', 900, UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 1 MONTH FROM plans WHERE code = 'ours-creator'");
$pdo->exec("INSERT INTO payments (user_id, email, subscription_id, provider, reference, kind, plan_id, period, description, currency, amount, full_amount, status, live, paid_at) VALUES (2, 'ngozi@example.com', 1, 'paystack', 'ss-0123456789abcdef0123', 'subscribe', 2, 'month', 'Creator plan, monthly', 'USD', 900, 900, 'paid', 1, UTC_TIMESTAMP())");
for ($d = 0; $d < 30; $d++) {
    $pdo->exec('INSERT INTO usage_events (user_id, source, provider, model, input_tokens, output_tokens, action, slug, plan_code, cost_micros, created_at) VALUES (' . (2 + $d % 4) . ", 'ours', 'gemini', 'gemini-flash-latest', " . (8000 + ($d * 7919) % 30000) . ', ' . (2000 + ($d * 3571) % 9000) . ", 'script', 'x', 'ours-free', 20000, UTC_TIMESTAMP() - INTERVAL $d DAY)");
}
echo "ready $base  (admin@example.com / correct horse battery)\n";
if (getenv('DEMO_READY')) {
    file_put_contents(getenv('DEMO_READY'), $base);
}
sleep(60 * (int) (getenv('DEMO_MINUTES') ?: 10));
