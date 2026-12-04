<?php
declare(strict_types=1);

require_once __DIR__ . '/../src/VentaRepository.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

$anio = filter_input(INPUT_GET, 'anio', FILTER_VALIDATE_INT) ?: (int) date('Y');

try {
    echo json_encode(
        (new VentaRepository())->ventasMensualesPorProducto($anio, 5),
        JSON_UNESCAPED_UNICODE | JSON_NUMERIC_CHECK
    );
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'No se pudo obtener las ventas por producto.']);
}