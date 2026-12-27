<?php
namespace App;

use PHPMailer\PHPMailer\PHPMailer;

final class Mailer
{
    /** Every email customers get: [when it is sent, subject, text]. Admin > Emails can change the wording. */
    public const TEMPLATES = [
        'verify' => ['Someone signs up', 'Confirm your email', "Hello {name},\n\nOpen this link to confirm your email and finish creating your account:\n{link}\n\nThe link works for one day. If you did not sign up, ignore this message."],
        'reset' => ['Someone asks for a new password', 'Reset your password', "Choose a new password here. The link works for one hour:\n{link}\n\nIf you did not ask for this, ignore this message. Your password stays the same."],
        'exists' => ['Someone signs up with an address that already has an account', 'You already have an account', "Someone, maybe you, tried to sign up with this email. You already have an account, so sign in instead:\n{link}\n\nForgot your password? Choose \"Forgot password\" on the sign-in screen."],
        'waiting' => ['An email is confirmed and approval is on', 'We have your request', "Hello {name},\n\nYour email is confirmed. We are letting people in a few at a time so that videos stay quick to make. We will email you as soon as your account is open, usually within one working day."],
        'approved' => ['You approve an account', 'Your account is open', "Hello {name},\n\nYour account is ready. Sign in and make your first video. It is free and needs no card:\n{link}"],
        'declined' => ['You decline an account', 'About your request', "Hello {name},\n\nWe cannot open an account for you right now. Reply to this email if you think that is a mistake."],
        'receipt' => ['A payment goes through', 'Receipt: {item}', "Thank you. We received {amount} for: {item}.\n\nYour receipt:\n{link}"],
        'renew_by_hand' => ['Three days before a plan ends and there is no saved card', 'Your {plan} plan ends on {date}', "Hello {name},\n\nYour {plan} plan ends on {date}. You paid without a saved card, so it does not renew by itself. To keep it, choose the plan again from {date}:\n{link}\n\nIf you do nothing you move to the Free plan. Your projects stay."],
        'renew_failed' => ['A renewal payment fails', 'We could not renew your {plan} plan', "Hello {name},\n\nYour bank did not accept the payment for your {plan} plan. You keep the plan until {date} while we try again.\n\nTo use another card, choose your plan again:\n{link}"],
        'ended' => ['A paid plan ends', 'Your {plan} plan has ended', "Hello {name},\n\nYour {plan} plan has ended and you are on the Free plan now. Your projects are safe. You can choose a plan again at any time:\n{link}"],
        'cancelled' => ['Someone cancels', 'Your plan is cancelled', "Hello {name},\n\nYou will not be charged again. You keep your plan until {date}, then move to the Free plan. Your projects stay.\n\nChanged your mind? You can turn renewal back on here:\n{link}"],
        'refund' => ['A refund is sent', 'Your refund is on its way', "We sent back {amount} for: {item}. Banks usually take 5 to 10 working days to show it."],
        'usage_80' => ['A customer has used 80% of the AI writing in their plan', 'You have used 80% of this month\'s AI writing', "Hello {name},\n\nYou have used 80% of the AI writing in your {plan} plan. You get more on {date}. If you need more before then, you can upgrade:\n{link}"],
        'usage_full' => ['A customer has used all of it', 'You have used all of this month\'s AI writing', "Hello {name},\n\nYou have used all the AI writing in your {plan} plan. You get more on {date}. You can still edit, record voice and make videos from scripts you already have.\n\nNeed more now?\n{link}"],
        'video_ready' => ['A video is finished', 'Your video is ready: {video}', "Hello {name},\n\nYour video \"{video}\" is ready. Watch it, download it or share it:\n{link}\n\nTo stop these emails, open Settings, then Notifications."],
        'video_failed' => ['A video could not be made', 'Your video was not made: {video}', "Hello {name},\n\nWe could not finish your video \"{video}\".\n\n{why}\n\nOpen it to try again:\n{link}"],
        'switched' => ['The AI that writes for a customer changes', 'You now use {ai}', "Hello {name},\n\nYour scripts are now written by {ai}, on the {plan} plan. Your videos, scripts and settings are all where you left them:\n{link}"],
        'switch_later' => ['A change of AI waits for the paid period to end', 'Your change to {ai} is set for {date}', "Hello {name},\n\nYou keep your current plan until {date}. Then you move to {ai} and the {plan} plan. Nothing you paid for is lost.\n\nChanged your mind? You can cancel the change here:\n{link}"],
        'email_change' => ['Someone asks to use a new email address', 'Confirm your new email', "Hello {name},\n\nOpen this link to use this address for your account:\n{link}\n\nThe link works for one day. If you did not ask for this, ignore this message."],
        'email_changed' => ['An account moves to a new email address', 'Your account email was changed', "Hello {name},\n\nYour account now uses {email}. If you did not do this, reply to this email at once."],
        'password_changed' => ['A password is changed in the account', 'Your password was changed', "Hello {name},\n\nThe password of your account was changed and other devices were signed out. If you did not do this, choose \"Forgot password\" on the sign-in screen."],
        'support_reply' => ['You answer a support message', 'Re: your message to us', "Hello {name},\n\n{reply}\n\nYou wrote:\n{question}"],
    ];

    public static function template(string $to, string $id, array $values = []): void
    {
        $values += ['link' => rtrim(Env::get('APP_URL'), '/') . '/app/', 'name' => 'there'];
        $fill = fn (string $s) => strtr($s, array_combine(array_map(fn ($k) => '{' . $k . '}', array_keys($values)), array_map('strval', array_values($values))));
        self::send($to, str_replace(["\r", "\n"], ' ', $fill(self::subject($id))), $fill(self::text($id)) . "\n\nShark Shorts Studio\n" . rtrim(Env::get('APP_URL'), '/'));
    }

    public static function subject(string $id): string
    {
        return Settings::get("mail_{$id}_subject") ?: self::TEMPLATES[$id][1];
    }

    public static function text(string $id): string
    {
        return Settings::get("mail_{$id}_text") ?: self::TEMPLATES[$id][2];
    }

    /** Something the people running the service should know now. */
    public static function alert(string $subject, string $text): void
    {
        $to = Settings::get('alert_email') ?: (string) Db::value("SELECT email FROM users WHERE role = 'admin' ORDER BY id LIMIT 1");
        if ($to !== '') {
            self::send($to, "[Studio alert] $subject", "$text\n\n" . rtrim(Env::get('APP_URL'), '/') . '/admin');
        }
    }

    public static function send(string $to, string $subject, string $text): void
    {
        if (Env::get('MAIL_HOST') === 'log') {
            file_put_contents(Env::storage() . '/mail.log', "To: $to\nSubject: $subject\n$text\n---\n", FILE_APPEND);
            return;
        }
        try {
            $m = new PHPMailer(true);
            $m->isSMTP();
            $m->Host = Env::get('MAIL_HOST');
            $m->Port = Env::int('MAIL_PORT', 465);
            $m->SMTPSecure = $m->Port === 587 ? PHPMailer::ENCRYPTION_STARTTLS : PHPMailer::ENCRYPTION_SMTPS;
            $m->SMTPAuth = true;
            $m->Username = Env::get('MAIL_USER');
            $m->Password = Env::get('MAIL_PASS');
            $m->CharSet = 'UTF-8';
            $m->setFrom(Env::get('MAIL_FROM'), Env::get('MAIL_FROM_NAME', 'Shark Shorts Studio'));
            $m->Timeout = 15;
            if (Settings::get('support_email') !== '') {
                $m->addReplyTo(Settings::get('support_email'));
            }
            $m->addAddress($to);
            $m->Subject = $subject;
            $m->Body = $text;
            $m->send();
        } catch (\Throwable $e) {
            error_log('mail failed: ' . $e->getMessage());
        }
    }
}
