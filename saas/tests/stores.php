<?php
/** Buying in the Android and iOS apps: the store is asked, and a purchase cannot be made up, borrowed or kept after it ends. */
require __DIR__ . '/setup.php';
$A = signup('a@example.com');
$B = signup('b@example.com');
$acc = fn (array $u) => req('GET', '/account', token: $u['token'])['json'];
$buy = fn (array $u, string $store, string $ref) => req('POST', '/billing/store', ['store' => $store, 'purchase' => $ref], $u['token']);
$idA = $acc($A)['billing']['storeAccount'];
check(preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/', $idA) === 1 && $idA !== $acc($B)['billing']['storeAccount'], 'each customer has their own store id');
check($acc($A)['billing']['stores'] === [] && $buy($A, 'google', 'tok')['status'] === 503, 'off until admin turns it on');

$rsa = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
$ec = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
openssl_pkey_export($rsa, $rsaPem);
openssl_pkey_export($ec, $ecPem);
file_put_contents("$tmp/keys.json", json_encode(['google' => json_encode(['client_email' => 'svc@x.test', 'private_key' => $rsaPem]), 'apple' => $ecPem]));
$o = php("\$k = json_decode(file_get_contents('$tmp/keys.json'), true); App\\Settings::setSecret('google_service_account', \$k['google']); App\\Settings::setSecret('apple_key', \$k['apple']);"
    . "foreach (['google_enabled' => '1', 'google_package' => 'com.x', 'apple_enabled' => '1', 'apple_bundle' => 'com.x', 'apple_issuer' => 'iss', 'apple_key_id' => 'kid'] as \$a => \$b) App\\Settings::set(\$a, \$b);");
check($o === '', 'settings saved', $o);
$pdo->exec("INSERT INTO store_products (store, product_id, plan_id, period) SELECT s, CONCAT(code, '.month'), id, 'month' FROM plans, (SELECT 'google' s UNION SELECT 'apple') x WHERE code IN ('ours-creator', 'ours-pro')");
$sub = fn (array $over = []) => $over + [
    'subscriptionState' => 'SUBSCRIPTION_STATE_ACTIVE', 'acknowledgementState' => 'ACKNOWLEDGEMENT_STATE_PENDING', 'externalAccountIdentifiers' => ['obfuscatedExternalAccountId' => $idA],
    'lineItems' => [['productId' => 'ours-creator.month', 'expiryTime' => gmdate('Y-m-d\TH:i:s\Z', time() + 30 * 86400), 'autoRenewingPlan' => ['autoRenewEnabled' => true]]],
];
$play = '/androidpublisher/v3/applications/com.x/purchases';
$google = fn (string $tok, array $body, int $status = 200) => fake('/_set', ['fixed' => ["$play/subscriptionsv2/tokens/$tok" => [$status, $body], '/token' => [200, ['access_token' => 'at']], "$play/subscriptions/ours-creator.month/tokens/$tok:acknowledge" => [200, ['ok' => true]]]]);
/** Did we sign the request the way the store checks it? */
$signed = function (string $jwt, $key, bool $isEc): bool {
    [$h, $c, $s] = explode('.', $jwt);
    $s = base64_decode(strtr($s, '-_', '+/'));
    if ($isEc) {
        $int = function (string $x) { $x = ltrim($x, "\0"); $x = ord($x[0]) > 127 ? "\0$x" : $x; return "\x02" . chr(strlen($x)) . $x; };
        $body = $int(substr($s, 0, 32)) . $int(substr($s, 32));
        $s = "\x30" . chr(strlen($body)) . $body;
    }
    return openssl_verify("$h.$c", $s, openssl_pkey_get_details($key)['key'], OPENSSL_ALGO_SHA256) === 1;
};

echo "google\n";
$google('good', $sub());
$r = $buy($A, 'google', 'good');
check($r['status'] === 200 && $r['json']['plan']['plan']['code'] === 'ours-creator' && $r['json']['plan']['subscription']['provider'] === 'google' && $r['json']['plan']['subscription']['renews'] === true, 'a real purchase opens the plan', $r['body']);
$seen = fake('/_state')['seen'];
check((bool) array_filter($seen, fn ($x) => str_ends_with($x['path'], ':acknowledge') && $x['auth'] === 'Bearer at'), 'and is confirmed to Google, which would refund it otherwise');
check($buy($A, 'google', 'good')['status'] === 200 && (int) $pdo->query("SELECT COUNT(*) FROM subscriptions WHERE status <> 'ended'")->fetchColumn() === 1, 'sending it twice changes nothing');
$r = $buy($B, 'google', 'good');
check($r['status'] === 409 && $acc($B)['plan']['plan']['free'] === true, 'someone else cannot use it', $r['body']);
$google('nobody', $sub(['externalAccountIdentifiers' => []]));
check($buy($B, 'google', 'nobody')['status'] === 409, 'a purchase without an owner is refused');
check($buy($B, 'google', 'made-up')['status'] === 422, 'a made-up purchase is refused');
$google('old', $sub(['subscriptionState' => 'SUBSCRIPTION_STATE_EXPIRED']));
check($buy($A, 'google', 'old')['status'] === 422, 'an ended purchase is refused');
$google('down', ['error' => 'x'], 500);
check($buy($A, 'google', 'down')['status'] === 502 && $acc($A)['plan']['plan']['code'] === 'ours-creator', 'Google being down takes nothing away');
$r = req('POST', '/billing/cancel', token: $A['token']);
check($r['status'] === 409 && str_contains($r['json']['error'], 'Google Play'), 'cancelling happens in the store', $r['body']);

$tick = fn () => php('App\Billing::tick();');
$expire = fn () => $pdo->exec("UPDATE subscriptions SET period_end = UTC_TIMESTAMP() - INTERVAL 1 HOUR, next_attempt_at = NULL WHERE status <> 'ended'");
$expire();
$google('good', $sub(['lineItems' => [['productId' => 'ours-pro.month', 'expiryTime' => gmdate('Y-m-d\TH:i:s\Z', time() + 60 * 86400), 'autoRenewingPlan' => ['autoRenewEnabled' => true]]]]));
$o = $tick();
check($o === '' && $acc($A)['plan']['plan']['code'] === 'ours-pro', 'a renewal and an upgrade made in Google Play are picked up', $o);
$expire();
$google('good', $sub(['subscriptionState' => 'SUBSCRIPTION_STATE_EXPIRED']));
$tick();
check($acc($A)['plan']['plan']['free'] === true, 'when it ends there, it ends here');

echo "apple\n";
$jws = fn (array $c) => 'x.' . rtrim(strtr(base64_encode(json_encode($c)), '+/', '-_'), '=') . '.x';
$apple = fn (string $tx, string $account, int $status = 1) => ['data' => [['lastTransactions' => [['status' => $status,
    'signedTransactionInfo' => $jws(['productId' => 'ours-creator.month', 'originalTransactionId' => $tx, 'appAccountToken' => $account, 'expiresDate' => (time() + 86400 * 30) * 1000]),
    'signedRenewalInfo' => $jws(['autoRenewStatus' => 0])]]]]];
fake('/_set', ['fixed' => ['/live/inApps/v1/subscriptions/100' => [200, $apple('100', $idA)], '/live/inApps/v1/subscriptions/200' => [200, $apple('200', $idA, 2)], '/sandbox/inApps/v1/subscriptions/300' => [200, $apple('300', $acc($B)['billing']['storeAccount'])]]]);
$r = $buy($A, 'apple', '100');
check($r['status'] === 200 && $r['json']['plan']['subscription']['provider'] === 'apple' && $r['json']['plan']['subscription']['renews'] === false, 'a real purchase opens the plan, and "will not renew" is understood', $r['body']);
check($buy($B, 'apple', '100')['status'] === 409, 'someone else cannot use it');
check($buy($A, 'apple', '200')['status'] === 422, 'an ended purchase is refused');
check($buy($B, 'apple', '300')['status'] === 200, 'a test purchase is found in the sandbox');
$last = array_values(array_filter(fake('/_state')['seen'], fn ($x) => str_starts_with($x['path'], '/live/inApps')));
$all = array_filter($last, fn ($x) => $signed(substr($x['auth'], 7), $ec, true));
check($last && count($all) === count($last), 'every request to Apple is signed correctly', [count($all), count($last)]);
finish();
