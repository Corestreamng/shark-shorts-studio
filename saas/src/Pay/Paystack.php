<?php
namespace App\Pay;

use App\Env;
use App\Http;
use App\HttpError;
use App\Settings;

final class Paystack implements Provider
{
    public function __construct(private bool $live)
    {
    }

    public static function secrets(): array
    {
        return ['secret' => 'Secret key'];
    }

    public static function methods(): array
    {
        return ['card' => 'Cards', 'bank_transfer' => 'Bank transfer', 'bank' => 'Bank account', 'ussd' => 'USSD', 'apple_pay' => 'Apple Pay', 'opay' => 'OPay'];
    }

    private function key(): string
    {
        return Settings::secret('paystack_' . ($this->live ? 'live' : 'test') . '_secret') ?? throw new HttpError(503, 'Payments are not set up yet.');
    }

    private function call(string $method, string $path, ?array $body = null): array
    {
        [$status, $j] = Http::call($method, rtrim(Env::get('PAYSTACK_API', 'https://api.paystack.co'), '/') . $path, ['Authorization: Bearer ' . $this->key()], $body);
        if ($status === 0 || $status >= 500) {
            throw new HttpError(502, 'We could not reach Paystack. Try again in a moment.');
        }
        return ($j ?? []) + ['status' => false, 'message' => "Paystack answered $status.", 'http' => $status];
    }

    public function checkout(string $reference, int $amount, string $currency, string $email, string $returnUrl): string
    {
        $methods = array_values(array_intersect(array_keys(self::methods()), explode(',', Settings::get('paystack_methods'))));
        $r = $this->call('POST', '/transaction/initialize', ['email' => $email, 'amount' => (string) $amount, 'currency' => $currency, 'reference' => $reference, 'callback_url' => $returnUrl]
            + ($methods && $currency === 'NGN' ? ['channels' => $methods] : []));
        $url = $r['data']['authorization_url'] ?? '';
        if (!$r['status'] || !str_starts_with($url, 'http')) {
            error_log('paystack checkout: ' . $r['message']);
            throw new HttpError(502, 'The payment page could not be opened. Try again, or choose another currency.');
        }
        return $url;
    }

    private function result(array $r): array
    {
        $d = $r['data'] ?? [];
        $a = $d['authorization'] ?? [];
        $status = match ($d['status'] ?? '') {
            'success' => 'paid',
            'failed', 'reversed', 'abandoned' => 'failed',
            default => $r['status'] ? 'pending' : 'failed',
        };
        // "paused" on a renewal means the bank wants the customer there to approve it.
        if (!empty($d['paused'])) {
            $status = 'failed';
        }
        return [
            'status' => $status, 'amount' => (int) ($d['amount'] ?? 0), 'currency' => (string) ($d['currency'] ?? ''), 'live' => ($d['domain'] ?? '') === 'live',
            'ref' => !empty($a['reusable']) && !empty($a['authorization_code']) ? json_encode(['code' => $a['authorization_code'], 'email' => $d['customer']['email'] ?? '']) : null,
            'card' => !empty($a['last4']) ? trim(ucfirst(trim((string) ($a['card_type'] ?? 'card'))) . ' ending ' . $a['last4']) : null,
            'error' => $status === 'paid' ? null : (string) ($d['gateway_response'] ?? $r['message'] ?? ''),
        ];
    }

    public function check(string $reference): array
    {
        $r = $this->call('GET', '/transaction/verify/' . rawurlencode($reference));
        // "abandoned" only means not paid yet: a bank transfer can arrive after the customer has left the page. It stays
        // waiting, and is checked again until the day is over.
        if (($r['data']['status'] ?? '') === 'abandoned') {
            $r['data']['status'] = 'pending';
        }
        // Not known there: the customer never opened the page.
        return $r['status'] ? $this->result($r) : ['status' => 'pending', 'amount' => 0, 'currency' => '', 'live' => $this->live, 'ref' => null, 'card' => null, 'error' => $r['message']];
    }

    public function charge(string $ref, string $reference, int $amount, string $currency, string $email): array
    {
        $saved = json_decode($ref, true) ?: [];
        return $this->result($this->call('POST', '/transaction/charge_authorization', [
            // Paystack ties a saved card to the email it was first used with.
            'authorization_code' => $saved['code'] ?? '', 'email' => ($saved['email'] ?? '') ?: $email, 'amount' => (string) $amount, 'currency' => $currency, 'reference' => $reference,
        ]));
    }

    public function refund(string $reference): bool
    {
        $r = $this->call('POST', '/refund', ['transaction' => $reference]);
        if (!$r['status']) {
            throw new HttpError(422, 'Paystack refused the refund: ' . $r['message']);
        }
        return ($r['data']['status'] ?? '') === 'processed';
    }

    public function message(string $body, array $server): ?array
    {
        $signature = $server['HTTP_X_PAYSTACK_SIGNATURE'] ?? '';
        try {
            $good = is_string($signature) && $signature !== '' && hash_equals(hash_hmac('sha512', $body, $this->key()), $signature);
        } catch (HttpError) {
            $good = false;
        }
        if (!$good) {
            return null;
        }
        $j = json_decode($body, true) ?: [];
        $d = $j['data'] ?? [];
        return match ($j['event'] ?? '') {
            'charge.success' => ['type' => 'payment', 'reference' => (string) ($d['reference'] ?? '')],
            'refund.processed' => ['type' => 'refund', 'reference' => (string) ($d['transaction_reference'] ?? $d['transaction']['reference'] ?? '')],
            default => ['type' => 'other', 'reference' => ''],
        };
    }

    public function test(): string
    {
        $key = $this->key();
        if (!str_starts_with($key, $this->live ? 'sk_live_' : 'sk_test_')) {
            throw new HttpError(422, 'This is not a ' . ($this->live ? 'live' : 'test') . ' secret key. It should start with ' . ($this->live ? 'sk_live_' : 'sk_test_') . '.');
        }
        $r = $this->call('GET', '/balance');
        if (!$r['status']) {
            throw new HttpError(422, 'Paystack refused the key: ' . $r['message']);
        }
        return 'Connected. Currencies on this Paystack account: ' . implode(', ', array_unique(array_column($r['data'] ?? [], 'currency'))) . '.';
    }
}
