<?php
declare(strict_types=1);

require_once __DIR__ . '/Database.php';

final class VentaRepository
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::connection();
    }

    /**
     * Datos de entrenamiento: X = número de mes, Y = total venta del mes.
     * Una fila por cada (año, mes) histórico, por eso un mismo mes se repite entre años.
     */
    public function ventasMensualesHistoricas(): array
    {
        $sql = "SELECT MONTH(fecha) AS mes,
                       YEAR(fecha)  AS anio,
                       ROUND(SUM(cantidad * precio_unitario), 2) AS total_venta_mes
                FROM ventas
                GROUP BY YEAR(fecha), MONTH(fecha)
                ORDER BY anio, mes";
        return $this->db->query($sql)->fetchAll();
    }

    /**
     * Los N productos activos más vendidos (por unidades).
     * Los productos archivados no aparecen, pero sus ventas siguen en el histórico.
     */
    public function topProductos(int $limite = 5): array
    {
        $sql = "SELECT p.id, p.codigo, p.nombre, p.imagen,
                       SUM(v.cantidad) AS unidades,
                       ROUND(SUM(v.cantidad * v.precio_unitario), 2) AS monto
                FROM ventas v
                JOIN productos p ON p.id = v.producto_id
                WHERE p.activo = 1
                GROUP BY p.id
                ORDER BY unidades DESC
                LIMIT :limite";
        $st = $this->db->prepare($sql);
        $st->bindValue(':limite', $limite, PDO::PARAM_INT);
        $st->execute();
        return $st->fetchAll();
    }

    /**
     * Unidades vendidas por mes (del año indicado) para los N productos activos principales.
     * El ranking se calcula solo sobre productos activos para que un archivado no ocupe un lugar.
     */
    public function ventasMensualesPorProducto(int $anio, int $limite = 5): array
    {
        $sql = "SELECT p.id, p.nombre,
                       MONTH(v.fecha) AS mes,
                       SUM(v.cantidad) AS unidades
                FROM ventas v
                JOIN productos p ON p.id = v.producto_id AND p.activo = 1
                WHERE YEAR(v.fecha) = :anio
                  AND p.id IN (SELECT id FROM (
                        SELECT v2.producto_id AS id
                        FROM ventas v2
                        JOIN productos p2 ON p2.id = v2.producto_id AND p2.activo = 1
                        GROUP BY v2.producto_id
                        ORDER BY SUM(v2.cantidad) DESC
                        LIMIT :limite) t)
                GROUP BY p.id, MONTH(v.fecha)
                ORDER BY p.id, mes";
        $st = $this->db->prepare($sql);
        $st->bindValue(':anio', $anio, PDO::PARAM_INT);
        $st->bindValue(':limite', $limite, PDO::PARAM_INT);
        $st->execute();
        return $st->fetchAll();
    }
}