<?php
namespace App;

use PHPMailer\PHPMailer\PHPMailer;

final class Mailer
{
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
            $m->addAddress($to);
            $m->Subject = $subject;
            $m->Body = $text;
            $m->send();
        } catch (\Throwable $e) {
            error_log('mail failed: ' . $e->getMessage());
        }
    }
}
