<?php
namespace App\Pay;

use App\Env;
use App\Http;
use App\HttpError;
use App\Settings;

/**
 * Google Play and App Store subscriptions. The phone sends what it was given at purchase; the store itself tells us
 * whether it is real and until when it is paid. Off until switched on in admin > Payment settings.
 *
 * check() answers ['product', 'until' (time), 'renews', 'ref', 'live', 'account'] or null when nothing is active.
 */
final class Store
{
    public const LABELS = ['google' => 'Google Play', 'apple' => 'App Store'];

    public static function enabled(string $store): bool
    {
        return isset(self::LABELS[$store]) && Settings::get("{$store}_enabled") === '1';
    }

    /** What the app passes to the store when buying, so a purchase cannot be moved to another account. */
    public static function accountId(int $userId): string
    {
        $h = hash_hmac('sha256', "store:$userId", (string) Env::get('APP_KEY'));
        // Apple wants a UUID; Google accepts any short text.
        return sprintf('%s-%s-4%s-a%s-%s', substr($h, 0, 8), substr($h, 8, 4), substr($h, 13, 3), substr($h, 17, 3), substr($h, 20, 12));
    }

    public static function check(string $store, string $ref): ?array
    {
        return $store === 'google' ? self::google($ref) : self::apple($ref);
    }

    private static function b64(string $s): string
    {
        return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
    }

    private static function jwt(array $head, array $claims, string $pem, bool $ec): string
    {
        $data = self::b64(json_encode($head)) . '.' . self::b64(json_encode($claims, JSON_UNESCAPED_SLASHES));
        if (!@openssl_sign($data, $sig, $pem, OPENSSL_ALGO_SHA256)) {
            throw new HttpError(503, 'The store key saved in admin is not valid.');
        }
        if ($ec) { // openssl writes DER; tokens want the two numbers side by side
            $rLen = ord($sig[3]);
            $r = substr($sig, 4, $rLen);
            $s = substr($sig, 6 + $rLen, ord($sig[5 + $rLen]));
            $sig = str_pad(ltrim($r, "\0"), 32, "\0", STR_PAD_LEFT) . str_pad(ltrim($s, "\0"), 32, "\0", STR_PAD_LEFT);
        }
        return "$data." . self::b64($sig);
    }

    private static function google(string $token): ?array
    {
        $acc = json_decode((string) Settings::secret('google_service_account'), true);
        $package = Settings::get('google_package');
        if (!is_array($acc) || $package === '') {
            throw new HttpError(503, 'Google Play purchases are not set up yet.');
        }
        $tokenUrl = Env::get('GOOGLE_TOKEN_URL', 'https://oauth2.googleapis.com/token');
        $jwt = self::jwt(['alg' => 'RS256', 'typ' => 'JWT'], ['iss' => $acc['client_email'] ?? '', 'scope' => 'https://www.googleapis.com/auth/androidpublisher', 'aud' => $tokenUrl, 'iat' => time(), 'exp' => time() + 600], (string) ($acc['private_key'] ?? ''), false);
        [, $t] = Http::call('POST', $tokenUrl, [], ['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt]);
        $auth = ['Authorization: Bearer ' . ($t['access_token'] ?? '')];
        $base = rtrim(Env::get('GOOGLE_PLAY_API', 'https://androidpublisher.googleapis.com'), '/') . '/androidpublisher/v3/applications/' . rawurlencode($package) . '/purchases';
        [$status, $j] = Http::call('GET', "$base/subscriptionsv2/tokens/" . rawurlencode($token), $auth);
        if ($status === 400 || $status === 404 || $status === 410) {
            return null;
        }
        if ($status !== 200) {
            throw new HttpError(502, 'We could not check this purchase with Google Play. Try again in a moment.');
        }
        $item = $j['lineItems'][0] ?? [];
        $until = strtotime($item['expiryTime'] ?? '') ?: 0;
        // CANCELED means "will not renew": it stays paid until it expires.
        if ($until <= time() || !in_array($j['subscriptionState'] ?? '', ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'], true)) {
            return null;
        }
        if (($j['acknowledgementState'] ?? '') === 'ACKNOWLEDGEMENT_STATE_PENDING') { // Google refunds after 3 days otherwise
            Http::call('POST', "$base/subscriptions/" . rawurlencode($item['productId']) . '/tokens/' . rawurlencode($token) . ':acknowledge', $auth, new \stdClass());
        }
        return ['product' => (string) $item['productId'], 'until' => $until, 'renews' => !empty($item['autoRenewingPlan']['autoRenewEnabled']), 'ref' => $token, 'live' => !isset($j['testPurchase']), 'account' => (string) ($j['externalAccountIdentifiers']['obfuscatedExternalAccountId'] ?? '')];
    }

    private static function apple(string $transaction): ?array
    {
        $key = (string) Settings::secret('apple_key');
        $bundle = Settings::get('apple_bundle');
        if ($key === '' || $bundle === '') {
            throw new HttpError(503, 'App Store purchases are not set up yet.');
        }
        $jwt = self::jwt(['alg' => 'ES256', 'kid' => Settings::get('apple_key_id'), 'typ' => 'JWT'], ['iss' => Settings::get('apple_issuer'), 'iat' => time(), 'exp' => time() + 600, 'aud' => 'appstoreconnect-v1', 'bid' => $bundle], $key, true);
        $live = true;
        foreach ([Env::get('APPLE_API', 'https://api.storekit.itunes.apple.com'), Env::get('APPLE_SANDBOX_API', 'https://api.storekit-sandbox.itunes.apple.com')] as $host) {
            [$status, $j] = Http::call('GET', rtrim($host, '/') . '/inApps/v1/subscriptions/' . rawurlencode($transaction), ["Authorization: Bearer $jwt"]);
            if ($status === 404) { // Apple's advice: ask live first, then the sandbox
                $live = false;
                continue;
            }
            if ($status !== 200) {
                throw new HttpError(502, 'We could not check this purchase with the App Store. Try again in a moment.');
            }
            foreach ($j['data'] ?? [] as $group) {
                foreach ($group['lastTransactions'] ?? [] as $t) {
                    // Both parts came straight from Apple over TLS, so they are read without checking the signature again.
                    $info = self::claims($t['signedTransactionInfo'] ?? '');
                    $renew = self::claims($t['signedRenewalInfo'] ?? '');
                    $until = max(intdiv((int) ($info['expiresDate'] ?? 0), 1000), intdiv((int) ($renew['gracePeriodExpiresDate'] ?? 0), 1000));
                    if (in_array($t['status'] ?? 0, [1, 4], true) && $until > time()) {
                        return ['product' => (string) $info['productId'], 'until' => $until, 'renews' => ($renew['autoRenewStatus'] ?? 0) === 1, 'ref' => (string) $info['originalTransactionId'], 'live' => $live, 'account' => (string) ($info['appAccountToken'] ?? '')];
                    }
                }
            }
            return null;
        }
        return null;
    }

    private static function claims(string $jws): array
    {
        return json_decode((string) base64_decode(strtr(explode('.', "$jws..")[1], '-_', '+/')), true) ?: [];
    }
}
