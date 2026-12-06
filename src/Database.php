<?php
declare(strict_types=1);

final class Database
{
    private static ?PDO $pdo = null;

    public static function connection(): PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        // En Vercel: Neon (Postgres), inyectado como DATABASE_URL.
        $url = getenv('DATABASE_URL') ?: getenv('POSTGRES_URL') ?: '';
        if ($url !== '') {
            $u = parse_url($url);
            $host = $u['host'] ?? '';
            $port = (int) ($u['port'] ?? 5432);
            $dbname = ltrim((string) ($u['path'] ?? ''), '/');
            $user = rawurldecode((string) ($u['user'] ?? ''));
            $pass = rawurldecode((string) ($u['pass'] ?? ''));

            $query = [];
            parse_str((string) ($u['query'] ?? ''), $query);

            $dsn = "pgsql:host={$host};port={$port};dbname={$dbname};sslmode=require";

            // Neon exige el ID de endpoint (SNI) cuando libpq es antiguo.
            $options = (string) ($query['options'] ?? '');
            if ($options === '') {
                if (preg_match('/^(.+?)-pooler\./', $host, $m)) {
                    $options = 'endpoint=' . $m[1];
                } elseif (preg_match('/^(ep-[^.]+)\./', $host, $m)) {
                    $options = 'endpoint=' . $m[1];
                }
            }
            if ($options !== '') {
                $dsn .= ";options='" . str_replace("'", '', $options) . "'";
            }

            self::$pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            return self::$pdo;
        }

        // En local (XAMPP): MySQL con config/database.php.
        $c = require __DIR__ . '/../config/database.php';
        $dsn = "mysql:host={$c['host']};port={$c['port']};dbname={$c['dbname']};charset={$c['charset']}";

        $opciones = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ];

        if (!empty($c['ssl_ca']) && is_file($c['ssl_ca'])) {
            $claveSsl = defined('Pdo\\Mysql::ATTR_SSL_CA')
                ? constant('Pdo\\Mysql::ATTR_SSL_CA')
                : PDO::MYSQL_ATTR_SSL_CA;
            $opciones[$claveSsl] = $c['ssl_ca'];
        }

        self::$pdo = new PDO($dsn, $c['user'], $c['pass'], $opciones);
        return self::$pdo;
    }
}
