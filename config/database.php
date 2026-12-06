<?php
declare(strict_types=1);

return [
    'host'    => getenv('DB_HOST') ?: '127.0.0.1',
    'port'    => (int) (getenv('DB_PORT') ?: 3306),
    'dbname'  => getenv('DB_NAME') ?: 'tienda_zapatillas',
    'user'    => getenv('DB_USER') ?: 'root',
    'pass'    => getenv('DB_PASS') !== false ? getenv('DB_PASS') : '',
    'charset' => 'utf8mb4',
    // TiDB Cloud exige TLS. El certificado es público y viaja en el repo.
    'ssl_ca'  => getenv('DB_SSL_CA') ?: __DIR__ . '/isrgrootx1.pem',
];
