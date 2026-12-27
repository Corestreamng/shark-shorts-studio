<?php
// Stands in for Paystack, Google and the AI companies in tests: php -S 127.0.0.1:PORT tests/fake.php
// State is one JSON file, so a test can also decide what the "bank" does next.
$file = getenv('FAKE_STATE');
$s = json_decode((string) @file_get_contents($file), true) ?: ['tx' => [], 'next_charge' => 'success', 'seen' => []];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$in = json_decode(file_get_contents('php://input'), true) ?: [];
$s['seen'][] = ['path' => $path, 'auth' => $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['HTTP_X_GOOG_API_KEY'] ?? '', 'in' => $in];
$out = null;
$tx = function (string $ref, string $status) use (&$s) {
    $t = $s['tx'][$ref];
    return ['status' => true, 'message' => 'ok', 'data' => ['status' => $status, 'reference' => $ref, 'amount' => $t['amount'], 'currency' => $t['currency'], 'domain' => 'test', 'gateway_response' => $status === 'success' ? 'Approved' : 'Insufficient Funds',
        'customer' => ['email' => $t['email']], 'authorization' => ($t['card'] ?? true) ? ['reusable' => true, 'authorization_code' => 'AUTH_x', 'card_type' => 'visa ', 'last4' => '4081'] : ['reusable' => false]]];
};
if ($path === '/_set') {
    $s = array_replace_recursive($s, $in);
    $out = ['ok' => true];
} elseif (isset($s['fixed'][$path])) { // an exact answer the test prepared: [status, body]
    http_response_code($s['fixed'][$path][0]);
    $out = $s['fixed'][$path][1];
} elseif ($path === '/_state') {
    $out = $s;
} elseif ($path === '/transaction/initialize') {
    $s['tx'][$in['reference']] = ['amount' => (int) $in['amount'], 'currency' => $in['currency'], 'email' => $in['email'], 'status' => 'ongoing', 'channels' => $in['channels'] ?? null, 'callback' => $in['callback_url']];
    $out = ['status' => true, 'message' => 'ok', 'data' => ['authorization_url' => 'https://checkout.example/' . $in['reference'], 'reference' => $in['reference']]];
} elseif (preg_match('#^/transaction/verify/(.+)$#', $path, $m)) {
    if (isset($s['tx'][$m[1]])) {
        $out = $tx($m[1], $s['tx'][$m[1]]['status']);
    } else {
        http_response_code(404);
        $out = ['status' => false, 'message' => 'Transaction reference not found'];
    }
} elseif ($path === '/transaction/charge_authorization') {
    $s['tx'][$in['reference']] = ['amount' => (int) $in['amount'], 'currency' => $in['currency'], 'email' => $in['email'], 'status' => $s['next_charge']];
    $out = $tx($in['reference'], $s['next_charge']);
} elseif ($path === '/refund') {
    $out = ['status' => true, 'message' => 'ok', 'data' => ['status' => 'pending']];
} elseif ($path === '/balance') {
    $out = ['status' => true, 'message' => 'ok', 'data' => [['currency' => 'NGN', 'balance' => 0], ['currency' => 'USD', 'balance' => 0]]];
} elseif (str_ends_with($path, ':generateContent')) {
    $out = ['candidates' => [['content' => ['parts' => [['text' => 'OK']]]]], 'usageMetadata' => ['promptTokenCount' => 1000, 'candidatesTokenCount' => 200, 'thoughtsTokenCount' => 50]];
}
file_put_contents($file, json_encode($s), LOCK_EX);
if ($out === null) {
    http_response_code(404);
    $out = ['status' => false, 'message' => 'no such fake'];
}
header('Content-Type: application/json');
echo json_encode($out);
