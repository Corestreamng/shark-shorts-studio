<?php
namespace App;

/**
 * Database copies in plain PHP, because shared hosting does not always have mysqldump. The file is gzipped SQL that
 * any MySQL client can load, one statement per line.
 */
final class Backup
{
    public static function dump(string $file): array
    {
        $db = Db::pdo();
        $out = gzopen("$file.part", 'wb6') ?: throw new \RuntimeException("cannot write $file");
        // One moment in time, while customers keep working.
        $db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $db->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
        gzwrite($out, "SET FOREIGN_KEY_CHECKS=0;\nSET time_zone='+00:00';\nSET sql_mode='NO_AUTO_VALUE_ON_ZERO';\n");
        $counts = [];
        foreach ($db->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN) as $t) {
            $create = str_replace("\n", ' ', $db->query("SHOW CREATE TABLE `$t`")->fetch(\PDO::FETCH_NUM)[1]);
            gzwrite($out, "DROP TABLE IF EXISTS `$t`;\n$create;\n");
            $counts[$t] = 0;
            $db->setAttribute(\PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, false);
            $rows = $db->query("SELECT * FROM `$t`");
            while ($r = $rows->fetch(\PDO::FETCH_NUM)) {
                // Quoted text cannot hold a real line break, so a line is always a whole statement.
                gzwrite($out, "INSERT INTO `$t` VALUES (" . implode(',', array_map(fn ($v) => $v === null ? 'NULL' : str_replace("\n", '\n', $db->quote((string) $v)), $r)) . ");\n");
                $counts[$t]++;
            }
            $rows->closeCursor();
            $db->setAttribute(\PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, true);
        }
        $db->exec('COMMIT');
        gzwrite($out, "SET FOREIGN_KEY_CHECKS=1;\n-- end\n");
        gzclose($out);
        chmod("$file.part", 0600);
        rename("$file.part", $file);
        return $counts;
    }

    /** Replaces the whole database with the copy. Refuses a file that was cut short. */
    public static function restore(string $file): array
    {
        $last = '';
        $in = gzopen($file, 'rb') ?: throw new \RuntimeException("cannot read $file");
        while (($line = gzgets($in)) !== false) {
            $last = $line;
        }
        if (trim($last) !== '-- end') {
            throw new \RuntimeException('This backup is not complete. Nothing was changed.');
        }
        gzrewind($in);
        $db = Db::pdo();
        // Tables added after the backup would otherwise stay and break the next migration.
        $db->exec('SET FOREIGN_KEY_CHECKS=0');
        foreach ($db->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN) as $t) {
            $db->exec("DROP TABLE `$t`");
        }
        while (($line = gzgets($in)) !== false) {
            if (!str_starts_with($line, '--')) {
                $db->exec($line);
            }
        }
        gzclose($in);
        return self::counts();
    }

    public static function counts(): array
    {
        $n = [];
        foreach (Db::pdo()->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN) as $t) {
            $n[$t] = (int) Db::value("SELECT COUNT(*) FROM `$t`");
        }
        return $n;
    }

    /** Once a day: 7 copies here, and one in object storage when it is set up. */
    public static function nightly(): void
    {
        $today = gmdate('Y-m-d');
        if (Settings::get('backup_day') === $today || (int) gmdate('G') < 2) {
            return;
        }
        Settings::set('backup_day', $today); // first, so a failing backup alerts once instead of every minute
        try {
            $dir = Env::storage('backups');
            self::dump("$dir/db-$today.sql.gz");
            $files = glob("$dir/db-*.sql.gz") ?: [];
            sort($files);
            foreach (array_slice($files, 0, -7) as $f) {
                unlink($f);
            }
            if (Storage::on()) {
                Storage::put("backups/db-$today.sql.gz", "$dir/db-$today.sql.gz");
                Storage::delete('backups/db-' . gmdate('Y-m-d', time() - 7 * 86400) . '.sql.gz'); // the privacy page promises 7 days
            }
        } catch (\Throwable $e) {
            Mailer::alert('The nightly backup failed', $e->getMessage());
            throw $e;
        }
    }
}
