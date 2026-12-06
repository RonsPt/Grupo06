<?php
declare(strict_types=1);

final class Database
{
    private static ?PDO $pdo = null;

    public static function connection(): PDO
    {
        if (self::$pdo === null) {
            $c = require __DIR__ . '/../config/database.php';
            $dsn = "mysql:host={$c['host']};port={$c['port']};dbname={$c['dbname']};charset={$c['charset']}";

            $opciones = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ];

            // En local (XAMPP) no hay certificado o no hace falta; en Vercel/TiDB sí.
            // PHP 8.5 movió la constante a Pdo\Mysql; en 8.3 seguimos con PDO.
            if (!empty($c['ssl_ca']) && is_file($c['ssl_ca'])) {
                $claveSsl = defined('Pdo\\Mysql::ATTR_SSL_CA')
                    ? constant('Pdo\\Mysql::ATTR_SSL_CA')
                    : PDO::MYSQL_ATTR_SSL_CA;
                $opciones[$claveSsl] = $c['ssl_ca'];
            }

            self::$pdo = new PDO($dsn, $c['user'], $c['pass'], $opciones);
        }
        return self::$pdo;
    }
}
