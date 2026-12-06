<?php
declare(strict_types=1);

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/BlobStorage.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

const CARPETA    = __DIR__ . '/../public/img/';
const MAX_BYTES  = 3 * 1024 * 1024;
const TIPOS      = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
const SQL_LISTAR = 'SELECT p.id, p.codigo, p.nombre, p.precio, p.stock, p.tallas,
                           p.descripcion, p.imagen, p.activo,
                           (SELECT COUNT(*) FROM ventas v WHERE v.producto_id = p.id) AS ventas
                    FROM productos p';

function responder(array $datos, int $codigo = 200): never
{
    http_response_code($codigo);
    echo json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_NUMERIC_CHECK);
    exit;
}

/** Código de "valor duplicado" en MySQL (1062) y Postgres (23505). */
function esDuplicado(PDOException $e): bool
{
    $codigo = (string) ($e->errorInfo[1] ?? '');
    return $codigo === '1062' || $codigo === '23505';
}

/** Postgres necesita RETURNING id; MySQL usa lastInsertId(). */
function idInsertado(PDO $db, PDOStatement $st): int
{
    return $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql'
        ? (int) $st->fetchColumn()
        : (int) $db->lastInsertId();
}

/** Borra fotos subidas desde el panel: en Vercel viven en Blob; en local, en public/img/. */
function borrarArchivo(?string $referencia): void
{
    if (!$referencia) {
        return;
    }
    if (preg_match('#^https?://#i', $referencia)) {
        (new BlobStorage())->borrar($referencia);
        return;
    }
    if (preg_match('/^zap-\d+-\d+\.(jpg|png|webp)$/', $referencia)) {
        @unlink(CARPETA . $referencia);
    }
}

/** Lee un campo de texto del POST, recortado y sin pasarse del máximo. */
function texto(string $clave, int $max): string
{
    $v = trim((string) ($_POST[$clave] ?? ''));
    return mb_strlen($v) > $max ? mb_substr($v, 0, $max) : $v;
}

function validarImagen(bool $obligatoria): ?array
{
    $a = $_FILES['imagen'] ?? null;
    if (!$a || ($a['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        if ($obligatoria) {
            responder(['error' => 'No se recibió la imagen.'], 400);
        }
        return null;
    }
    if ($a['error'] !== UPLOAD_ERR_OK) {
        responder(['error' => 'La imagen no se pudo leer.'], 400);
    }
    if ($a['size'] > MAX_BYTES) {
        responder(['error' => 'La imagen supera los 3 MB.'], 413);
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($a['tmp_name']);
    if (!isset(TIPOS[$mime])) {
        responder(['error' => 'Solo se permiten JPG, PNG o WEBP.'], 415);
    }
    return ['mime' => $mime, 'ext' => TIPOS[$mime], 'temp' => $a['tmp_name']];
}

/** Guarda la imagen validada en Vercel Blob (o en public/img/ si se corre en XAMPP). */
function moverImagen(array $imagen, int $id): string
{
    $nombre = sprintf('zap-%d-%d.%s', $id, time(), $imagen['ext']);
    $blob = new BlobStorage();

    if ($blob->disponible()) {
        try {
            return $blob->subir($imagen['temp'], $nombre, $imagen['mime']);
        } catch (Throwable $e) {
            responder(['error' => 'No se pudo subir la imagen al almacenamiento.'], 500);
        }
    }

    if (!is_dir(CARPETA)) {
        mkdir(CARPETA, 0775, true);
    }
    if (!move_uploaded_file($imagen['temp'], CARPETA . $nombre)) {
        responder(['error' => 'No se pudo guardar la imagen en public/img/.'], 500);
    }
    return $nombre;
}

/** Valida los campos comunes de crear/editar. Devuelve la fila limpia. */
function datosProducto(array $actual = []): array
{
    $codigo = strtoupper(texto('codigo', 10));
    if ($codigo === '' && $actual !== []) {
        $codigo = (string) $actual['codigo'];   // edición sin cambiar el código
    }
    if ($codigo === '' || !preg_match('/^[A-Z0-9_-]{2,10}$/', $codigo)) {
        responder(['error' => 'El código debe tener de 2 a 10 caracteres (letras, números, - o _).'], 400);
    }
    $nombre = texto('nombre', 80);
    if ($nombre === '') {
        responder(['error' => 'El nombre es obligatorio.'], 400);
    }
    $precio = filter_var($_POST['precio'] ?? null, FILTER_VALIDATE_FLOAT);
    if ($precio === false || $precio === null || $precio < 0) {
        responder(['error' => 'El precio debe ser un número mayor o igual a 0.'], 400);
    }
    $stock = filter_var($_POST['stock'] ?? null, FILTER_VALIDATE_INT);
    if ($stock === false || $stock === null || $stock < 0) {
        $stock = 0;
    }
    return [
        'codigo'      => $codigo,
        'nombre'      => $nombre,
        'precio'      => number_format($precio, 2, '.', ''),
        'stock'       => $stock,
        'tallas'      => texto('tallas', 40),
        'descripcion' => texto('descripcion', 1000),
    ];
}

try {
    $db = Database::connection();

    // Listado de productos (GET) o acciones sobre un producto (POST)
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $incluirArchivados = filter_input(INPUT_GET, 'incluir_archivados', FILTER_VALIDATE_BOOLEAN);
        $sql = SQL_LISTAR
            . ($incluirArchivados ? '' : ' WHERE p.activo = TRUE')
            . ' ORDER BY p.activo DESC, p.id';
        responder($db->query($sql)->fetchAll());
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        responder(['error' => 'Método no permitido.'], 405);
    }

    $accion = (string) ($_POST['accion'] ?? '');
    $idFiltro = filter_var($_POST['id'] ?? null, FILTER_VALIDATE_INT);
    $id     = $idFiltro === false ? null : $idFiltro;

    $consulta = $db->prepare('SELECT * FROM productos WHERE id = ?');
    $consulta->execute([$id]);
    $producto = $id ? $consulta->fetch() : false;

    // Crear ficha nueva
    if ($accion === 'crear') {
        $campos = datosProducto();
        $imagen = validarImagen(false);

        $insert = $db->prepare(
            'INSERT INTO productos (codigo, nombre, precio, stock, tallas, descripcion, imagen)
             VALUES (:codigo, :nombre, :precio, :stock, :tallas, :descripcion, NULL)'
            . ($db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql' ? ' RETURNING id' : '')
        );
        try {
            $insert->execute($campos);
        } catch (PDOException $e) {
            if (esDuplicado($e)) {
                responder(['error' => "El código {$campos['codigo']} ya existe."], 409);
            }
            throw $e;
        }
        $idNuevo = idInsertado($db, $insert);

        if ($imagen) {
            $nombre = moverImagen($imagen, $idNuevo);
            $db->prepare('UPDATE productos SET imagen = ? WHERE id = ?')->execute([$nombre, $idNuevo]);
        }
        $consulta->execute([$idNuevo]);
        responder(['producto' => $consulta->fetch()], 201);
    }

    if (!$producto) {
        responder(['error' => 'Producto no encontrado.'], 404);
    }

    // Editar ficha
    if ($accion === 'editar') {
        $campos = datosProducto($producto);
        $imagen = validarImagen(false);

        if ($imagen) {
            $campos['imagen'] = moverImagen($imagen, (int) $producto['id']);
        }
        $sql = 'UPDATE productos SET codigo = :codigo, nombre = :nombre, precio = :precio,
                       stock = :stock, tallas = :tallas, descripcion = :descripcion'
             . (isset($campos['imagen']) ? ', imagen = :imagen' : '')
             . ' WHERE id = :id';
        $campos['id'] = (int) $producto['id'];
        try {
            $db->prepare($sql)->execute($campos);
        } catch (PDOException $e) {
            if (esDuplicado($e)) {
                responder(['error' => "El código {$campos['codigo']} ya existe."], 409);
            }
            throw $e;
        }
        if (isset($campos['imagen'])) {
            borrarArchivo($producto['imagen']);   // recién reemplazada
        }
        $consulta->execute([$producto['id']]);
        responder(['producto' => $consulta->fetch()]);
    }

    // Cambiar solo la imagen
    if ($accion === 'subir') {
        $imagen = validarImagen(true);
        $nombre = moverImagen($imagen, (int) $producto['id']);
        borrarArchivo($producto['imagen']);
        $db->prepare('UPDATE productos SET imagen = ? WHERE id = ?')->execute([$nombre, $producto['id']]);
        responder(['imagen' => $nombre]);
    }

    // Quitar la imagen 
    if ($accion === 'quitar') {
        borrarArchivo($producto['imagen']);
        $db->prepare('UPDATE productos SET imagen = NULL WHERE id = ?')->execute([$producto['id']]);
        responder(['imagen' => null]);
    }

    //  Archivar la zapatilla (conserva sus ventas y se puede restaurar)
    if ($accion === 'archivar') {
        $db->prepare('UPDATE productos SET activo = FALSE WHERE id = ?')->execute([$producto['id']]);
        responder(['archivado' => (int) $producto['id']]);
    }

    //  Restaurar la zapatilla archivada
    if ($accion === 'restaurar') {
        $db->prepare('UPDATE productos SET activo = TRUE WHERE id = ?')->execute([$producto['id']]);
        responder(['restaurado' => (int) $producto['id']]);
    }

    //  Eliminar definitivamente (solo si no tiene ventas)
    if ($accion === 'eliminar') {
        $ventas = $db->prepare('SELECT COUNT(*) FROM ventas WHERE producto_id = ?');
        $ventas->execute([$producto['id']]);
        if ((int) $ventas->fetchColumn() > 0) {
            responder(['error' => 'No se puede eliminar: tiene ventas registradas. Archívalo para ocultarlo sin perder el historial.'], 409);
        }
        borrarArchivo($producto['imagen']);
        $db->prepare('DELETE FROM productos WHERE id = ?')->execute([$producto['id']]);
        responder(['eliminado' => (int) $producto['id']]);
    }

    responder(['error' => 'Acción no válida.'], 400);
} catch (Throwable $e) {
    responder(['error' => 'Error del servidor.'], 500);
}
