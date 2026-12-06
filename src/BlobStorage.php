<?php
declare(strict_types=1);

/**
 * Puente mínimo con la REST API de Vercel Blob, sin dependencias Composer.
 * Funciona con token de lectura/escritura (BLOB_READ_WRITE_TOKEN) o con el
 * token OIDC que Vercel inyecta en cada petición (BLOB_STORE_ID + header).
 */
final class BlobStorage
{
    private const API = 'https://vercel.com/api/blob';
    private const VERSION = '13';

    private ?string $token;
    private ?string $storeId;

    public function __construct()
    {
        $rw = getenv('BLOB_READ_WRITE_TOKEN') ?: '';

        if ($rw !== '') {
            $partes = explode('_', $rw);
            $this->token = $rw;
            $this->storeId = $partes[2] ?? null;   // vercel_blob_rw_<store>_<secreto>
            return;
        }

        $store = getenv('BLOB_STORE_ID') ?: '';
        $oidc = $_SERVER['HTTP_X_VERCEL_OIDC_TOKEN'] ?? '';
        if ($oidc === '') {
            $oidc = getenv('VERCEL_OIDC_TOKEN') ?: '';
        }

        $this->token = $oidc !== '' ? $oidc : null;
        $this->storeId = str_starts_with($store, 'store_') ? substr($store, 6) : ($store !== '' ? $store : null);
    }

    public function disponible(): bool
    {
        return $this->token !== null && $this->storeId !== null;
    }

    /** Sube el archivo temporal y devuelve la URL pública del blob. */
    public function subir(string $temporal, string $nombre, string $mime): string
    {
        if (!$this->disponible()) {
            throw new RuntimeException('Vercel Blob no está configurado.');
        }

        $cuerpo = file_get_contents($temporal);
        if ($cuerpo === false) {
            throw new RuntimeException('No se pudo leer el archivo temporal.');
        }

        $url = self::API . '/?' . http_build_query(['pathname' => $nombre]);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => 'PUT',
            CURLOPT_POSTFIELDS    => $cuerpo,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT       => 30,
            CURLOPT_HTTPHEADER    => [
                'Authorization: Bearer ' . $this->token,
                'x-vercel-blob-store-id: ' . $this->storeId,
                'x-api-version: ' . self::VERSION,
                'x-vercel-blob-access: public',
                'x-content-type: ' . $mime,
                'x-add-random-suffix: 1',
                'Content-Type: application/octet-stream',
                'Expect:',
            ],
        ]);

        $respuesta = curl_exec($ch);
        $error = curl_error($ch);
        $codigo = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($respuesta === false || $codigo >= 400) {
            throw new RuntimeException('Vercel Blob rechazó la subida (HTTP ' . $codigo . '). ' . $error);
        }

        $datos = json_decode($respuesta, true);
        if (!is_array($datos) || empty($datos['url'])) {
            throw new RuntimeException('Respuesta inesperada de Vercel Blob.');
        }

        return (string) $datos['url'];
    }

    /** Borra un blob por su URL pública. Ignora URLs que no sean de Vercel Blob. */
    public function borrar(string $url): void
    {
        if (!$this->disponible()) {
            return;
        }

        $host = parse_url($url, PHP_URL_HOST);
        if (!is_string($host) || !str_ends_with($host, '.blob.vercel-storage.com')) {
            return;
        }

        $ch = curl_init(self::API . '/delete');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => json_encode(['urls' => [$url]]),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 15,
            CURLOPT_HTTPHEADER     => [
                'Authorization: Bearer ' . $this->token,
                'x-vercel-blob-store-id: ' . $this->storeId,
                'x-api-version: ' . self::VERSION,
                'Content-Type: application/json',
            ],
        ]);

        curl_exec($ch);
        curl_close($ch);
    }
}
