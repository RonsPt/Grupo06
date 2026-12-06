<?php
declare(strict_types=1);

require_once __DIR__ . '/../src/Database.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

function responder(array $datos, int $codigo = 200): never
{
    http_response_code($codigo);
    echo json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_NUMERIC_CHECK);
    exit;
}

function filtrosGet(bool $pg): array
{
    $where = [];
    $params = [];

    $anio = filter_input(INPUT_GET, 'anio', FILTER_VALIDATE_INT);
    $mes = filter_input(INPUT_GET, 'mes', FILTER_VALIDATE_INT);
    $productoId = filter_input(INPUT_GET, 'producto_id', FILTER_VALIDATE_INT);

    if ($anio) {
        $where[] = $pg ? 'EXTRACT(YEAR FROM v.fecha) = :anio' : 'YEAR(v.fecha) = :anio';
        $params[':anio'] = $anio;
    }
    if ($mes && $mes >= 1 && $mes <= 12) {
        $where[] = $pg ? 'EXTRACT(MONTH FROM v.fecha) = :mes' : 'MONTH(v.fecha) = :mes';
        $params[':mes'] = $mes;
    }
    if ($productoId) {
        $where[] = 'v.producto_id = :producto_id';
        $params[':producto_id'] = $productoId;
    }

    return [$where ? 'WHERE ' . implode(' AND ', $where) : '', $params];
}

function fechaValida(string $fecha): bool
{
    $d = DateTimeImmutable::createFromFormat('Y-m-d', $fecha);
    return $d !== false && $d->format('Y-m-d') === $fecha;
}

function ventaPorId(PDO $db, int $id): ?array
{
    $sql = 'SELECT v.id, v.producto_id, v.fecha, v.cantidad, v.precio_unitario,
                   ROUND(v.cantidad * v.precio_unitario, 2) AS total,
                   p.codigo AS producto_codigo, p.nombre AS producto_nombre,
                   p.activo AS producto_activo
            FROM ventas v
            JOIN productos p ON p.id = v.producto_id
            WHERE v.id = ?';
    $st = $db->prepare($sql);
    $st->execute([$id]);
    $fila = $st->fetch();
    return $fila ?: null;
}

try {
    $db = Database::connection();
    $pg = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql';

    // Listado con filtros y paginación 
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        [$whereSql, $params] = filtrosGet($pg);

        $porPagina = (int) ($_GET['por_pagina'] ?? 20);
        $porPagina = max(5, min(100, $porPagina));
        $pagina = max(1, (int) ($_GET['pagina'] ?? 1));

        $conteo = $db->prepare("SELECT COUNT(*) FROM ventas v $whereSql");
        $conteo->execute($params);
        $total = (int) $conteo->fetchColumn();
        $paginas = max(1, (int) ceil($total / $porPagina));
        $pagina = min($pagina, $paginas);
        $offset = ($pagina - 1) * $porPagina;

        $sql = "SELECT v.id, v.producto_id, v.fecha, v.cantidad, v.precio_unitario,
                       ROUND(v.cantidad * v.precio_unitario, 2) AS total,
                       p.codigo AS producto_codigo, p.nombre AS producto_nombre,
                       p.activo AS producto_activo
                FROM ventas v
                JOIN productos p ON p.id = v.producto_id
                $whereSql
                ORDER BY v.fecha DESC, v.id DESC
                LIMIT :limite OFFSET :offset";
        $lista = $db->prepare($sql);
        foreach ($params as $clave => $valor) {
            $lista->bindValue($clave, $valor, PDO::PARAM_INT);
        }
        $lista->bindValue(':limite', $porPagina, PDO::PARAM_INT);
        $lista->bindValue(':offset', $offset, PDO::PARAM_INT);
        $lista->execute();

        $resumenSt = $db->prepare(
            "SELECT COUNT(*) AS registros,
                    COALESCE(SUM(v.cantidad), 0) AS unidades,
                    ROUND(COALESCE(SUM(v.cantidad * v.precio_unitario), 0), 2) AS monto
             FROM ventas v
             $whereSql"
        );
        $resumenSt->execute($params);

        $anios = $db->query($pg
            ? 'SELECT DISTINCT EXTRACT(YEAR FROM fecha)::int AS anio FROM ventas ORDER BY anio DESC'
            : 'SELECT DISTINCT YEAR(fecha) AS anio FROM ventas ORDER BY anio DESC')->fetchAll();
        $productos = $db->query(
            'SELECT id, codigo, nombre, precio, activo
             FROM productos
             ORDER BY activo DESC, nombre'
        )->fetchAll();

        responder([
            'ventas' => $lista->fetchAll(),
            'resumen' => $resumenSt->fetch(),
            'paginacion' => [
                'pagina' => $pagina,
                'por_pagina' => $porPagina,
                'total' => $total,
                'paginas' => $paginas,
            ],
            'anios' => $anios,
            'productos' => $productos,
        ]);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        responder(['error' => 'Método no permitido.'], 405);
    }

    $accion = (string) ($_POST['accion'] ?? '');
    $id = filter_var($_POST['id'] ?? null, FILTER_VALIDATE_INT);
    $id = $id === false ? null : $id;

    // Eliminar venta
    if ($accion === 'eliminar') {
        if (!$id) {
            responder(['error' => 'Venta no encontrada.'], 404);
        }
        $st = $db->prepare('DELETE FROM ventas WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) {
            responder(['error' => 'Venta no encontrada.'], 404);
        }
        responder(['eliminado' => $id]);
    }

    // Crear / editar venta 
    if ($accion !== 'crear' && $accion !== 'editar') {
        responder(['error' => 'Acción no válida.'], 400);
    }

    $productoId = filter_var($_POST['producto_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$productoId) {
        responder(['error' => 'Selecciona un producto válido.'], 400);
    }

    $productoSt = $db->prepare('SELECT id, precio, activo FROM productos WHERE id = ?');
    $productoSt->execute([$productoId]);
    $producto = $productoSt->fetch();
    if (!$producto) {
        responder(['error' => 'El producto seleccionado no existe.'], 404);
    }

    $fecha = trim((string) ($_POST['fecha'] ?? ''));
    if (!fechaValida($fecha)) {
        responder(['error' => 'La fecha no es válida.'], 400);
    }

    $cantidad = filter_var($_POST['cantidad'] ?? null, FILTER_VALIDATE_INT, [
        'options' => ['min_range' => 1],
    ]);
    if ($cantidad === false) {
        responder(['error' => 'La cantidad debe ser un entero mayor que cero.'], 400);
    }

    $precio = filter_var($_POST['precio_unitario'] ?? null, FILTER_VALIDATE_FLOAT);
    if ($precio === false || $precio === null || $precio < 0) {
        $precio = (float) $producto['precio'];
    }

    if ($accion === 'editar') {
        if (!$id) {
            responder(['error' => 'Venta no encontrada.'], 404);
        }
        $existe = $db->prepare('SELECT COUNT(*) FROM ventas WHERE id = ?');
        $existe->execute([$id]);
        if ((int) $existe->fetchColumn() === 0) {
            responder(['error' => 'Venta no encontrada.'], 404);
        }

        $st = $db->prepare(
            'UPDATE ventas
             SET producto_id = :producto_id, fecha = :fecha,
                 cantidad = :cantidad, precio_unitario = :precio
             WHERE id = :id'
        );
        $st->execute([
            ':producto_id' => $productoId,
            ':fecha' => $fecha,
            ':cantidad' => $cantidad,
            ':precio' => number_format($precio, 2, '.', ''),
            ':id' => $id,
        ]);
        responder(['venta' => ventaPorId($db, $id)]);
    }

    $st = $db->prepare(
        'INSERT INTO ventas (producto_id, fecha, cantidad, precio_unitario)
         VALUES (:producto_id, :fecha, :cantidad, :precio)'
        . ($pg ? ' RETURNING id' : '')
    );
    $st->execute([
        ':producto_id' => $productoId,
        ':fecha' => $fecha,
        ':cantidad' => $cantidad,
        ':precio' => number_format($precio, 2, '.', ''),
    ]);

    $idNuevo = $pg ? (int) $st->fetchColumn() : (int) $db->lastInsertId();
    responder(['venta' => ventaPorId($db, $idNuevo)], 201);
} catch (Throwable $e) {
    responder(['error' => 'Error del servidor al procesar las ventas.'], 500);
}
