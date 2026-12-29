<?php
namespace App;

final class App
{
    public static function run(): void
    {
        ini_set('display_errors', '0');
        try {
            self::cors();
            if (Http::method() !== 'OPTIONS') {
                self::route(Http::method(), Http::path());
            }
        } catch (HttpError $e) {
            self::fail($e->status, $e->getMessage(), $e->data);
        } catch (\Throwable $e) {
            error_log((string) $e);
            self::fail(500, 'Something went wrong on our side. Try again.');
        }
    }

    private static function fail(int $status, string $message, array $data = []): void
    {
        if (headers_sent()) {
            return;
        }
        $path = Http::path();
        $isPage = Http::method() === 'GET' && !str_starts_with($path, '/api/') && !str_starts_with($path, '/worker/') && str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'text/html');
        if ($isPage || str_starts_with($path, '/admin') || (str_starts_with($path, '/auth/') && !str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json'))) {
            Http::page($status === 404 ? 'We could not find that page' : 'Sorry', '<p>' . Http::e($status === 404 ? 'The link may be old. Start again from the home page.' : $message) . '</p><p><a href="' . Http::e(rtrim(Env::get('APP_URL'), '/')) . '/">Home page</a></p>', $status);
        } else {
            Http::json(['error' => $message] + $data, $status);
        }
    }

    /** Tokens travel in headers, never cookies, so allowing the web app's own origin is enough. */
    private static function cors(): void
    {
        $allowed = [];
        foreach (explode(',', Env::get('APP_URL') . ',' . Env::get('APP_RETURN_URLS')) as $u) {
            $p = parse_url(trim($u));
            if (isset($p['scheme'], $p['host']) && str_starts_with($p['scheme'], 'http')) {
                $allowed[] = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
            }
        }
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '' && in_array($origin, $allowed, true)) {
            header("Access-Control-Allow-Origin: $origin");
            header('Vary: Origin');
            header('Access-Control-Allow-Headers: authorization, content-type');
            header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        }
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: no-referrer');
    }

    private static function route(string $m, string $path): void
    {
        if (Worker::paused() && !in_array($m, ['GET', 'HEAD'], true) && !str_starts_with($path, '/webhooks/') && !str_starts_with($path, '/worker/')) {
            throw new HttpError(503, 'We are updating the service. Try again in a few minutes.');
        }
        if (str_starts_with($path, '/api/')) {
            $seg = array_values(array_filter(explode('/', substr($path, 5)), fn ($s) => $s !== ''));
            foreach ($seg as $i => $s) {
                $seg[$i] = $s = rawurldecode($s);
                if ($s === '.' || $s === '..' || !preg_match('/^[A-Za-z0-9_.:-]+$/', $s)) {
                    throw new HttpError(404, 'Not available');
                }
            }
            $read = $m === 'GET' || $m === 'HEAD';
            $user = ($read && isset($_GET['s'])) ? (Auth::fromSignedLink($path) ?? throw new HttpError(401, 'This link has expired.')) : Auth::require();
            Gateway::handle($user, $m, $seg);
            return;
        }
        if (str_starts_with($path, '/worker/')) {
            Remote::handle($m, $path);
            return;
        }
        if ($path === '/admin' || str_starts_with($path, '/admin/')) {
            Admin::handle($m, rtrim($path, '/'));
            return;
        }
        $q = fn (string $k) => is_string($_GET[$k] ?? null) ? $_GET[$k] : '';
        switch ("$m $path") {
            case 'POST /auth/register': Http::json(Auth::register(Http::input())); return;
            case 'GET /auth/verify': Auth::verifyPage($q('token')); return;
            case 'POST /auth/verify': Auth::verify(Http::str($_POST, 'token', 100)); return;
            case 'POST /auth/login': Http::json(Auth::login(Http::input())); return;
            case 'POST /auth/forgot': Http::json(Auth::forgot(Http::input())); return;
            case 'GET /auth/forgot':
                Http::page('Reset your password', '<p>Open the app, choose "Forgot password" on the sign-in screen and enter your email.</p>');
                return;
            case 'GET /auth/reset': Auth::resetPage($q('token')); return;
            case 'POST /auth/reset': Auth::reset($_POST); return;
            case 'GET /auth/google/start': Auth::googleStart(); return;
            case 'GET /auth/google/callback': Auth::googleCallback(); return;
            case 'POST /auth/exchange': Http::json(Auth::exchange(Http::input())); return;
            case 'POST /auth/logout': Auth::logout(Auth::require()); Http::json(['ok' => true]); return;
            case 'GET /content': Http::json(Account::content()); return;
            case 'GET /account': Http::json(Account::view(Auth::require())); return;
            case 'PUT /account': $user = Auth::require(); Account::update($user, Http::input()); Http::json(Account::view(Auth::require())); return;
            case 'POST /account/email': Http::json(Auth::changeEmail(Auth::require(), Http::input())); return;
            case 'POST /account/password': Auth::changePassword(Auth::require(), Http::input()); Http::json(['ok' => true]); return;
            case 'GET /account/devices': Http::json(Account::devices(Auth::require(), $_GET)); return;
            case 'POST /account/signout-others': $user = Auth::require(); Auth::signOutOthers($user); Http::json(Account::devices($user)); return;
            case 'GET /account/storage': Http::json(Account::storage(Auth::require(), $_GET)); return;
            case 'GET /account/export': Http::json(Account::export(Auth::require())); return;
            case 'GET /account/switch': Http::json(Switching::quote(Auth::require(), $_GET)); return;
            case 'POST /account/switch': Http::json(Switching::start(Auth::require(), Http::input())); return;
            case 'GET /support': Http::json(Account::messages(Auth::require(), $_GET)); return;
            case 'GET /billing/receipts': Http::json(Billing::receiptPage((int) Auth::require()['id'], $_GET)); return;
            case 'GET /auth/email': Auth::emailPage($q('token')); return;
            case 'POST /auth/email': Auth::confirmEmail(Http::str($_POST, 'token', 100)); return;
            case 'PUT /account/ai':
                $user = Auth::require();
                Ai::save($user, Http::input());
                Http::json(Account::view(Db::row('SELECT * FROM users WHERE id = ?', [$user['id']])));
                return;
            case 'DELETE /account':
                $user = Auth::require();
                Auth::mustBeThem($user, Http::input()['password'] ?? null);
                Account::delete((int) $user['id']);
                Http::json(['ok' => true]);
                return;
            case 'GET /plans': Http::json(Billing::catalog() + ['currency' => Billing::defaultCurrency()]); return;
            case 'POST /billing/checkout': Http::json(Billing::checkout(Auth::require(), Http::input())); return;
            case 'POST /billing/cancel': $user = Auth::require(); Billing::cancel($user); Http::json(Account::view($user)); return;
            case 'POST /billing/resume': $user = Auth::require(); Billing::resume($user); Http::json(Account::view($user)); return;
            case 'POST /billing/store': $user = Auth::require(); Billing::storePurchase($user, Http::input()); Http::json(Account::view($user)); return;
            case 'GET /billing/return': Site::paid($q('reference')); return;
            case 'POST /support': Account::support(Auth::require(), Http::input()); Http::json(['ok' => true]); return;
            case 'GET /health': Http::json(Watch::health()); return;
            case 'POST /report': Account::report(Auth::require(), Http::input()); Http::json(['ok' => true]); return;
            // Play Store requires a way to delete an account without the app.
            case 'GET /delete-account':
                Http::page('Delete your account', '<p>This removes your account, videos and saved AI key. It cannot be undone. Signed up with Google? Use "Forgot password" in the app once to set a password, or delete the account from the app.</p><form method="post"><label>Email<br><input type="email" name="email" required></label><label>Password<br><input type="password" name="password" required></label><button>Delete my account</button></form>');
                return;
            case 'POST /delete-account':
                $s = Auth::login($_POST);
                $u = Auth::fromToken($s['token']);
                Account::delete((int) $u['id']);
                Http::page('Account deleted', '<p>Your account and files have been removed.</p>');
                return;
        }
        if ($m === 'POST' && preg_match('#^/webhooks/([a-z]+)$#', $path, $x)) {
            Billing::webhook($x[1]);
            return;
        }
        if ($m === 'GET' && preg_match('#^/receipt/(ss-[a-f0-9]{20})$#', $path, $x)) {
            Site::receipt($x[1], $q('k'));
            return;
        }
        if (in_array($m, ['GET', 'HEAD'], true) && preg_match('#^/site/style/([a-z0-9][a-z0-9-]{0,80})/(poster|preview)$#', $path, $x)) {
            if (!in_array($x[1], Site::homeStyleIds(), true)) {
                throw new HttpError(404, 'Not found');
            }
            Styles::media($x[1], $x[2]);
            return;
        }
        if (Site::handle($m, $path)) {
            return;
        }
        throw new HttpError(404, 'Not found');
    }
}
