<?php
namespace App\Pay;

/**
 * A way to take money on the web. Plans, limits, receipts, renewals and refunds know nothing about the company
 * behind it. To add one (Stripe next): write a class like Paystack, list it in Billing::PROVIDERS, done.
 *
 * check() and charge() both answer with a result:
 *   status   'paid' | 'pending' | 'failed'
 *   amount, currency, live   what was really charged, to compare with what we asked for
 *   ref      what charge() needs next time (stored encrypted), or null when it cannot be charged again
 *   card     "Visa ending 4081", for the customer
 *   error    why it failed, in the provider's words
 */
interface Provider
{
    /** Settings this provider needs, as [key => label]. Stored encrypted, once for test and once for live. */
    public static function secrets(): array;

    /** Ways to pay a customer may be offered, as [id => label] (cards, bank transfer, Apple Pay). */
    public static function methods(): array;

    /** @return string the page where the customer pays */
    public function checkout(string $reference, int $amount, string $currency, string $email, string $returnUrl): string;

    public function check(string $reference): array;

    public function charge(string $ref, string $reference, int $amount, string $currency, string $email): array;

    /** @return bool true when the money is already on its way back, false when a later message confirms it */
    public function refund(string $reference): bool;

    /**
     * Reads a message from the provider. Null when the signature is wrong.
     * @return ?array{type: 'payment'|'refund'|'other', reference: string}
     */
    public function message(string $body, array $server): ?array;

    /** A harmless call that proves the keys work. Throws HttpError with the reason when they do not. */
    public function test(): string;
}
