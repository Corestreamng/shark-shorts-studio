<?php
namespace App;

/** Accounts: email + password (verified), Google sign-in, bearer sessions. */
final class Auth
{
    private const SESSION_DAYS = 30;

    private static function url(string $path): string
    {
        return rtrim(Env::get('APP_URL'), '/') . $path;
    }

    private static function oneTime(string $kind, ?int $userId, int $minutes, ?string $data = null): string
    {
        $t = Crypto::token();
        Db::run(
            'INSERT INTO one_time (hash, kind, user_id, data, expires_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL ? MINUTE)',
            [hash('sha256', $t), $kind, $userId, $data, $minutes]
        );
        return $t;
    }

    /** Single use: the row is deleted as it is read, so two requests cannot both spend it. */
    private static function spend(string $kind, string $token): ?array
    {
        $hash = hash('sha256', $token);
        $row = Db::row('SELECT * FROM one_time WHERE hash = ? AND kind = ? AND expires_at > UTC_TIMESTAMP()', [$hash, $kind]);
        if (!$row || Db::run('DELETE FROM one_time WHERE hash = ?', [$hash])->rowCount() !== 1) {
            return null;
        }
        return $row;
    }

    private static function checkPassword(string $p): void
    {
        if (strlen($p) < 10 || strlen($p) > 200) {
            throw new HttpError(422, 'Use a password of at least 10 characters.');
        }
    }

    private static function hashPassword(string $p): string
    {
        return password_hash($p, defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT);
    }

    /**
     * Anyone may ask for an account, but while approval is on an admin lets each person in: on shared hosting the
     * renderer runs AI-written code without an OS sandbox, so strangers must not get an account by default.
     * Addresses in ALLOWED_EMAILS skip the wait.
     */
    private static function invited(string $email): bool
    {
        if (Settings::get('approval_needed') !== '1') {
            return true;
        }
        foreach (array_filter(array_map(fn ($x) => strtolower(trim($x)), explode(',', Env::get('ALLOWED_EMAILS')))) as $allowed) {
            if ($email === $allowed || (str_starts_with($allowed, '@') && str_ends_with($email, $allowed))) {
                return true;
            }
        }
        return false;
    }

    /** Always answers the same way, so nobody can probe which emails have accounts. */
    public static function register(array $in): array
    {
        Http::rateLimit('register:' . Http::ip(), 10, 3600);
        $email = strtolower(Http::str($in, 'email'));
        $name = Http::str($in, 'name', 80);
        $password = is_string($in['password'] ?? null) ? $in['password'] : '';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new HttpError(422, 'Enter a valid email address.');
        }
        self::checkPassword($password);
        if (Settings::get('signups_open') === '0' && !self::invited($email)) {
            throw new HttpError(403, 'New sign-ups are closed for the moment. Please come back soon.');
        }
        $hash = self::hashPassword($password);
        $user = Db::row('SELECT id, verified_at FROM users WHERE email = ?', [$email]);
        if ($user && $user['verified_at']) {
            Mailer::template($email, 'exists');
        } else {
            if ($user) {
                Db::run('UPDATE users SET password_hash = ?, name = ? WHERE id = ?', [$hash, $name ?: 'Creator', $user['id']]);
                $id = (int) $user['id'];
            } else {
                Db::run('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)', [$email, $name ?: 'Creator', $hash]);
                $id = (int) Db::pdo()->lastInsertId();
            }
            // Older links are void: the newest sign-up decides the password.
            Db::run("DELETE FROM one_time WHERE user_id = ? AND kind = 'verify'", [$id]);
            $t = self::oneTime('verify', $id, 1440);
            Mailer::template($email, 'verify', ['name' => $name ?: 'there', 'link' => self::url("/auth/verify?token=$t")]);
        }
        return ['message' => 'Check your email for a link to finish signing up.'];
    }

    /** A button, not an automatic confirm: mail scanners open links, and that must not activate accounts. */
    public static function verifyPage(string $token): void
    {
        Http::page('Confirm your email', '<form method="post" action="' . Http::e(self::url('/auth/verify')) . '"><input type="hidden" name="token" value="' . Http::e($token) . '"><button>Confirm my email</button></form>');
    }

    public static function verify(string $token): void
    {
        $row = self::spend('verify', $token);
        if (!$row) {
            Http::page('Link expired', '<p>This link was already used or is too old. Sign up again to get a new one.</p>', 400);
            return;
        }
        Db::run('UPDATE users SET verified_at = UTC_TIMESTAMP() WHERE id = ?', [$row['user_id']]);
        if (self::admit((int) $row['user_id'])) {
            Http::page('Email confirmed', '<p>Your account is ready.</p><p><a class="button" href="' . Http::e(self::url('/app/')) . '">Sign in and make a video</a></p>');
        } else {
            Http::page('Email confirmed', '<p>Thank you. We are letting people in a few at a time so that videos stay quick to make. We will email you as soon as your account is open, usually within one working day.</p>');
        }
    }

    /** After an email address is confirmed: in straight away, or in line for the admin. */
    private static function admit(int $id): bool
    {
        $u = Db::row('SELECT * FROM users WHERE id = ?', [$id]);
        if ($u['approval'] === 'pending' && self::invited($u['email'])) {
            Db::run("UPDATE users SET approval = 'approved' WHERE id = ?", [$id]);
            return true;
        }
        if ($u['approval'] === 'pending') {
            Mailer::template($u['email'], 'waiting', ['name' => $u['name']]);
            Mailer::alert('Someone is waiting to be let in', "{$u['name']} <{$u['email']}> confirmed their email. Approve or decline in admin > Approvals.");
        }
        return $u['approval'] === 'approved';
    }

    private static function mustBeApproved(array $user): void
    {
        if ($user['approval'] !== 'approved') {
            throw new HttpError(403, $user['approval'] === 'pending'
                ? 'Your account is waiting to be opened. We will email you as soon as it is, usually within one working day.'
                : 'We could not open an account for this email. Contact support if you think that is a mistake.', ['waiting' => $user['approval'] === 'pending']);
        }
    }

    public static function login(array $in): array
    {
        return self::startSession(self::checkLogin($in));
    }

    /** Email and password only. @return array the user */
    public static function checkLogin(array $in): array
    {
        $email = strtolower(Http::str($in, 'email'));
        Http::rateLimit('login-ip:' . Http::ip(), 30, 900);
        Http::rateLimit('login:' . $email, 10, 900);
        $password = is_string($in['password'] ?? null) ? $in['password'] : '';
        $user = Db::row('SELECT * FROM users WHERE email = ?', [$email]);
        // Always verify against some hash, so a missing account takes as long as a wrong password.
        static $dummy = null;
        $dummy ??= self::hashPassword('no-such-account');
        $ok = password_verify($password, $user['password_hash'] ?? $dummy);
        if (!$user || !$user['password_hash'] || !$ok) {
            throw new HttpError(401, 'Wrong email or password.');
        }
        if (!$user['verified_at']) {
            throw new HttpError(403, 'Confirm your email first. Check your inbox for the link.');
        }
        return $user;
    }

    public static function forgot(array $in): array
    {
        Http::rateLimit('forgot-ip:' . Http::ip(), 10, 3600);
        $email = strtolower(Http::str($in, 'email'));
        $user = Db::row('SELECT id FROM users WHERE email = ?', [$email]);
        if ($user) {
            Http::rateLimit('forgot:' . $email, 3, 3600);
            $t = self::oneTime('reset', (int) $user['id'], 60);
            Mailer::template($email, 'reset', ['link' => self::url("/auth/reset?token=$t")]);
        }
        return ['message' => 'If that email has an account, a reset link is on its way.'];
    }

    public static function resetPage(string $token): void
    {
        Http::page('Choose a new password', '<form method="post" action="' . Http::e(self::url('/auth/reset')) . '"><input type="hidden" name="token" value="' . Http::e($token) . '"><label>New password (10+ characters)<br><input type="password" name="password" minlength="10" required></label><button>Save password</button></form>');
    }

    public static function reset(array $in): void
    {
        $password = is_string($in['password'] ?? null) ? $in['password'] : '';
        self::checkPassword($password);
        $row = self::spend('reset', Http::str($in, 'token', 100));
        if (!$row) {
            Http::page('Link expired', '<p>Ask for a new reset link in the app.</p>', 400);
            return;
        }
        Db::run('UPDATE users SET password_hash = ?, verified_at = COALESCE(verified_at, UTC_TIMESTAMP()) WHERE id = ?', [self::hashPassword($password), $row['user_id']]);
        Db::run('DELETE FROM sessions WHERE user_id = ?', [$row['user_id']]);
        self::admit((int) $row['user_id']); // the reset link proved the address as well
        Http::page('Password saved', '<p>Go back to the app and sign in.</p>');
    }

    public static function startSession(array $user, bool $admin = false): array
    {
        if ($user['suspended']) {
            throw new HttpError(403, 'This account is suspended. Contact support.');
        }
        self::mustBeApproved($user);
        $id = Crypto::token(18);
        $secret = Crypto::token();
        $media = Crypto::token();
        Db::run(
            'INSERT INTO sessions (id, user_id, token_hash, media_key, csrf, is_admin, expires_at, device, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL ? HOUR, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
            [$id, $user['id'], hash('sha256', $secret), $media, Crypto::token(), (int) $admin, $admin ? 12 : self::SESSION_DAYS * 24, self::device()]
        );
        return ['token' => "$id.$secret", 'sessionId' => $id, 'mediaKey' => $media, 'user' => ['email' => $user['email'], 'name' => $user['name']]];
    }

    private static function session(string $id): ?array
    {
        return Db::row(
            'SELECT u.*, s.id AS sid, s.token_hash, s.media_key, s.csrf, s.is_admin, s.created_at AS signed_in_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP() AND u.suspended = 0 AND u.approval = \'approved\'',
            [$id]
        );
    }

    public static function fromToken(string $token): ?array
    {
        [$id, $secret] = array_pad(explode('.', $token, 2), 2, '');
        $s = $id !== '' && $secret !== '' ? self::session($id) : null;
        return $s && hash_equals($s['token_hash'], hash('sha256', $secret)) ? $s : null;
    }

    /** Signed media link (?u=session&s=expiry.signature): read-only, one path, a few hours. */
    public static function fromSignedLink(string $path): ?array
    {
        $u = $_GET['u'] ?? '';
        $sig = $_GET['s'] ?? '';
        if (!is_string($u) || !is_string($sig) || !preg_match('/^(\d{1,12})\.([A-Za-z0-9_-]{43})$/', $sig, $m)) {
            return null;
        }
        $exp = (int) $m[1];
        if ($exp < time() || $exp > time() + 86400) {
            return null;
        }
        $s = self::session($u);
        return $s && hash_equals(Crypto::b64url(hash_hmac('sha256', "$path\n$exp", $s['media_key'], true)), $m[2]) ? $s : null;
    }

    public static function bearer(): string
    {
        $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        return preg_match('/^Bearer\s+(\S+)$/i', $h, $m) ? $m[1] : '';
    }

    public static function require(): array
    {
        $user = self::fromToken(self::bearer());
        if (!$user) {
            throw new HttpError(401, 'Please sign in again.');
        }
        Db::run('UPDATE users SET last_seen_at = UTC_TIMESTAMP() WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE)', [$user['id']]);
        Db::run('UPDATE sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE)', [$user['sid']]);
        return $user;
    }

    /** A name a person can recognise in their list of signed-in devices. */
    private static function device(): string
    {
        $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
        if (str_starts_with($ua, 'Dart/')) {
            return 'The app';
        }
        $browser = match (true) {
            str_contains($ua, 'Edg/') => 'Edge', str_contains($ua, 'Firefox/') => 'Firefox', str_contains($ua, 'Chrome/') => 'Chrome', str_contains($ua, 'Safari/') => 'Safari', default => 'A browser',
        };
        $on = match (true) {
            str_contains($ua, 'Android') => 'Android', str_contains($ua, 'iPhone') || str_contains($ua, 'iPad') => 'iPhone or iPad', str_contains($ua, 'Windows') => 'Windows', str_contains($ua, 'Mac OS') => 'Mac', str_contains($ua, 'Linux') => 'Linux', default => '',
        };
        return $on === '' ? $browser : "$browser on $on";
    }

    public static function logout(array $user): void
    {
        Db::run('DELETE FROM sessions WHERE id = ?', [$user['sid']]);
    }

    // ---------- the signed-in person changing their own account

    public static function changePassword(array $user, array $in): void
    {
        Http::rateLimit("password:{$user['id']}", 10, 900);
        $new = is_string($in['password'] ?? null) ? $in['password'] : '';
        self::checkPassword($new);
        self::mustBeThem($user, $in['current'] ?? null);
        Db::run('UPDATE users SET password_hash = ? WHERE id = ?', [self::hashPassword($new), $user['id']]);
        self::signOutOthers($user);
        Mailer::template($user['email'], 'password_changed', ['name' => $user['name']]);
    }

    /** The password, or for someone who signs in with Google, a sign-in from the last few minutes. */
    public static function mustBeThem(array $user, mixed $password): void
    {
        if (is_string($password) && $password !== '') {
            Http::rateLimit("check:{$user['id']}", 10, 900);
            if ($user['password_hash'] && password_verify($password, $user['password_hash'])) {
                return;
            }
            throw new HttpError(403, 'That password is not right.', ['confirm' => 'password']);
        }
        if ($user['google_sub'] && $user['signed_in_at'] && strtotime($user['signed_in_at'] . ' UTC') > time() - 600) {
            return;
        }
        throw new HttpError(403, $user['password_hash'] ? 'Enter your password to continue.' : 'For your safety, sign out, sign in with Google again, then try this within 10 minutes.', ['confirm' => $user['password_hash'] ? 'password' : 'google']);
    }

    public static function signOutOthers(array $user): void
    {
        Db::run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [$user['id'], $user['sid']]);
    }

    public static function changeEmail(array $user, array $in): array
    {
        Http::rateLimit("email:{$user['id']}", 5, 3600);
        $email = strtolower(Http::str($in, 'email'));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $email === $user['email']) {
            throw new HttpError(422, 'Enter a different, valid email address.');
        }
        self::mustBeThem($user, $in['password'] ?? null);
        // The same answer either way, so nobody learns which addresses have accounts.
        if (!Db::value('SELECT 1 FROM users WHERE email = ?', [$email])) {
            Db::run("DELETE FROM one_time WHERE user_id = ? AND kind = 'email'", [$user['id']]);
            $t = self::oneTime('email', (int) $user['id'], 1440, $email);
            Mailer::template($email, 'email_change', ['name' => $user['name'], 'link' => self::url("/auth/email?token=$t")]);
        }
        return ['message' => "Open the link we sent to $email. Your email changes when you do."];
    }

    public static function emailPage(string $token): void
    {
        Http::page('Confirm your new email', '<form method="post" action="' . Http::e(self::url('/auth/email')) . '"><input type="hidden" name="token" value="' . Http::e($token) . '"><button>Use this email</button></form>');
    }

    public static function confirmEmail(string $token): void
    {
        $row = self::spend('email', $token);
        $u = $row ? Db::row('SELECT * FROM users WHERE id = ?', [$row['user_id']]) : null;
        if (!$u || Db::value('SELECT 1 FROM users WHERE email = ?', [$row['data']])) {
            Http::page('Link expired', '<p>Ask for the change again in your settings.</p>', 400);
            return;
        }
        Db::run('UPDATE users SET email = ? WHERE id = ?', [$row['data'], $u['id']]);
        Db::run("DELETE FROM one_time WHERE user_id = ? AND kind IN ('reset','verify')", [$u['id']]);
        Mailer::template($u['email'], 'email_changed', ['name' => $u['name'], 'email' => $row['data']]);
        Http::page('Email changed', '<p>Use the new address the next time you sign in.</p>');
    }

    // ---------- Google (authorization code flow; the app proves it started the sign-in with a verifier)

    private static function returnUrls(): array
    {
        return array_values(array_filter(array_map('trim', explode(',', Env::get('APP_RETURN_URLS')))));
    }

    public static function googleStart(): void
    {
        $challenge = $_GET['challenge'] ?? '';
        $return = $_GET['return'] ?? '';
        if (Env::get('GOOGLE_CLIENT_ID') === '') {
            throw new HttpError(503, 'Google sign-in is not set up yet.');
        }
        if (!is_string($challenge) || !preg_match('/^[A-Za-z0-9_-]{43}$/', $challenge) || !in_array($return, self::returnUrls(), true)) {
            throw new HttpError(400, 'Bad sign-in request.');
        }
        Http::rateLimit('google:' . Http::ip(), 30, 900);
        $state = self::oneTime('oauth', null, 10, json_encode([$challenge, $return]));
        header('Location: https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
            'client_id' => Env::get('GOOGLE_CLIENT_ID'),
            'redirect_uri' => self::url('/auth/google/callback'),
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'prompt' => 'select_account',
        ]), true, 302);
    }

    public static function googleCallback(): void
    {
        $row = self::spend('oauth', is_string($_GET['state'] ?? null) ? $_GET['state'] : '');
        if (!$row || !is_string($_GET['code'] ?? null)) {
            Http::page('Sign-in not finished', '<p>Go back to the app and try again.</p>', 400);
            return;
        }
        [$challenge, $return] = json_decode($row['data'], true);
        $ch = curl_init('https://oauth2.googleapis.com/token');
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_POSTFIELDS => http_build_query([
            'code' => $_GET['code'], 'client_id' => Env::get('GOOGLE_CLIENT_ID'), 'client_secret' => Env::get('GOOGLE_CLIENT_SECRET'),
            'redirect_uri' => self::url('/auth/google/callback'), 'grant_type' => 'authorization_code',
        ])]);
        $res = json_decode((string) curl_exec($ch), true);
        // The ID token came straight from Google over TLS, so its claims are checked without re-verifying the signature.
        $claims = json_decode(base64_decode(strtr(explode('.', $res['id_token'] ?? '..')[1], '-_', '+/')), true);
        if (!$claims || ($claims['aud'] ?? '') !== Env::get('GOOGLE_CLIENT_ID') || !in_array($claims['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true)
            || ($claims['exp'] ?? 0) < time() || !($claims['email_verified'] ?? false) || empty($claims['sub'])) {
            Http::page('Sign-in failed', '<p>Google could not confirm your account. Try again.</p>', 400);
            return;
        }
        $known = Db::value('SELECT 1 FROM users WHERE google_sub = ? OR email = ?', [$claims['sub'], strtolower($claims['email'])]);
        if (!$known && Settings::get('signups_open') === '0' && !self::invited(strtolower($claims['email']))) {
            Http::page('Sign-ups are closed', '<p>New sign-ups are closed for the moment. Please come back soon.</p>', 403);
            return;
        }
        $id = self::googleUser($claims['sub'], strtolower($claims['email']), mb_substr($claims['name'] ?? 'Creator', 0, 80));
        if (!$known) {
            self::admit($id);
        }
        $u = Db::row('SELECT * FROM users WHERE id = ?', [$id]);
        if ($u['approval'] !== 'approved') {
            Http::page($u['approval'] === 'pending' ? 'You are on the list' : 'Account not open', '<p>' . ($u['approval'] === 'pending'
                ? 'Your account is waiting to be opened. We will email you as soon as it is, usually within one working day.'
                : 'We could not open an account for this email. Contact support if you think that is a mistake.') . '</p>', 403);
            return;
        }
        $code = self::oneTime('code', $id, 5, $challenge);
        header('Location: ' . $return . (str_contains($return, '://auth') ? '?' : '#') . 'code=' . $code, true, 302);
    }

    public static function googleUser(string $sub, string $email, string $name): int
    {
        $user = Db::row('SELECT * FROM users WHERE google_sub = ?', [$sub]) ?? Db::row('SELECT * FROM users WHERE email = ?', [$email]);
        if (!$user) {
            Db::run('INSERT INTO users (email, name, google_sub, verified_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$email, $name, $sub]);
            return (int) Db::pdo()->lastInsertId();
        }
        if (!$user['verified_at']) {
            // Someone else may have pre-registered this address with their own password: drop it.
            Db::run('UPDATE users SET password_hash = NULL, verified_at = UTC_TIMESTAMP() WHERE id = ?', [$user['id']]);
            Db::run('DELETE FROM sessions WHERE user_id = ?', [$user['id']]);
            self::admit((int) $user['id']);
        }
        Db::run('UPDATE users SET google_sub = ? WHERE id = ?', [$sub, $user['id']]);
        return (int) $user['id'];
    }

    public static function exchange(array $in): array
    {
        Http::rateLimit('exchange:' . Http::ip(), 30, 900);
        $row = self::spend('code', Http::str($in, 'code', 100));
        $verifier = Http::str($in, 'verifier', 128);
        if (!$row || !hash_equals((string) $row['data'], Crypto::b64url(hash('sha256', $verifier, true)))) {
            throw new HttpError(401, 'Sign-in expired. Please try again.');
        }
        return self::startSession(Db::row('SELECT * FROM users WHERE id = ?', [$row['user_id']]));
    }
}
