<?php
/** A copy of the database comes back exactly, and a broken copy is refused before anything is touched. */
require __DIR__ . '/setup.php';
$A = signup('a@example.com');
$odd = "line one\nline 'two' \"x\" \\ back; -- end\r\n\tnaïve ₦ 🦈 \0 zero";
$st = $pdo->prepare("INSERT INTO notes (user_id, author, body) SELECT id, 'x', ? FROM users LIMIT 1");
$st->execute([$odd]);
req('PUT', '/account/ai', ['mode' => 'own', 'provider' => 'anthropic', 'apiKey' => 'test-secret-key-123456'], $A['token']);
$run = function (string $cmd) use ($root) {
    exec(PHP_BINARY . " $root/bin/$cmd 2>&1", $o, $rc);
    return [$rc, implode("\n", $o)];
};
$sum = function () use ($pdo) {
    $t = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    return $pdo->query('CHECKSUM TABLE `' . implode('`, `', $t) . '`')->fetchAll(PDO::FETCH_KEY_PAIR);
};
[$rc, $o] = $run("backup.php $tmp/x.sql.gz");
$before = $sum();
$rows = json_decode($o, true)['rows'];
check($rc === 0 && $rows['users'] === 1 && $rows['plans'] === 6, 'copy made', $o);
check(substr(sprintf('%o', fileperms("$tmp/x.sql.gz")), -3) === '600', 'only the owner can read it');
$pdo->exec('DELETE FROM users');
$pdo->exec('CREATE TABLE later (id INT)');
$pdo->exec("UPDATE plans SET name = 'broken'");
file_put_contents("$tmp/cut.sql.gz", substr(file_get_contents("$tmp/x.sql.gz"), 0, 3000));
[$rc] = $run("restore.php $tmp/cut.sql.gz --replace-everything");
check($rc !== 0 && (int) $pdo->query('SELECT COUNT(*) FROM plans')->fetchColumn() === 6, 'a copy that was cut short is refused, nothing changes');
check($run("restore.php $tmp/x.sql.gz")[0] !== 0, 'restoring needs the long option');
[$rc, $o] = $run("restore.php $tmp/x.sql.gz --replace-everything");
check($rc === 0 && $sum() === $before, 'restored exactly, extra tables gone', [$o, array_diff_assoc($sum(), $before)]);
check($pdo->query('SELECT body FROM notes')->fetchColumn() === $odd, 'quotes, line breaks and emoji survive');
check(req('GET', '/account', token: $A['token'])['json']['ai']['hasKey'] === true, 'customers stay signed in, with their saved key');
[$rc, $o] = $run('health.php');
check($rc === 0, 'health check passes', $o);
exec('APP_KEY=' . escapeshellarg(base64_encode(random_bytes(32))) . ' ' . PHP_BINARY . " -d variables_order=EGPCS $root/bin/health.php 2>&1", $o2, $rc);
check($rc !== 0 && str_contains(implode($o2), 'APP_KEY is not the key'), 'and notices the wrong encryption key', $o2);
finish();
