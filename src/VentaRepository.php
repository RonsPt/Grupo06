<?php
declare(strict_types=1);

require_once __DIR__ . '/Database.php';

final class VentaRepository
{
    private PDO $db;
    private bool $pg;

    public function __construct()
    {
        $this->db = Database::connection();
        $this->pg = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql';
    }

    /**
     * Datos de entrenamiento: X = número de mes, Y = total venta del mes.
     * Una fila por cada (año, mes) histórico, por eso un mismo mes se repite entre años.
     */
    public function ventasMensualesHistoricas(): array
    {
        $mes = $this->pg ? 'EXTRACT(MONTH FROM fecha)::int' : 'MONTH(fecha)';
        $anio = $this->pg ? 'EXTRACT(YEAR FROM fecha)::int' : 'YEAR(fecha)';
        $sql = "SELECT {$mes} AS mes,
                       {$anio} AS anio,
                       ROUND(SUM(cantidad * precio_unitario), 2) AS total_venta_mes
                FROM ventas
                GROUP BY " . ($this->pg ? 'EXTRACT(YEAR FROM fecha), EXTRACT(MONTH FROM fecha)' : 'YEAR(fecha), MONTH(fecha)') . "
                ORDER BY anio, mes";
        return $this->db->query($sql)->fetchAll();
    }

    /**
     * Los N productos activos más vendidos (por unidades).
     * Los productos archivados no aparecen, pero sus ventas siguen en el histórico.
     */
    public function topProductos(int $limite = 5): array
    {
        $activo = $this->pg ? 'TRUE' : '1';
        $uds = $this->pg ? 'SUM(v.cantidad)::int' : 'SUM(v.cantidad)';
        $grupo = $this->pg ? 'p.id, p.codigo, p.nombre, p.imagen' : 'p.id';
        $sql = "SELECT p.id, p.codigo, p.nombre, p.imagen,
                       {$uds} AS unidades,
                       ROUND(SUM(v.cantidad * v.precio_unitario), 2) AS monto
                FROM ventas v
                JOIN productos p ON p.id = v.producto_id
                WHERE p.activo = {$activo}
                GROUP BY {$grupo}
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
        $activo = $this->pg ? 'TRUE' : '1';
        $mes = $this->pg ? 'EXTRACT(MONTH FROM v.fecha)::int' : 'MONTH(v.fecha)';
        $anioSql = $this->pg ? 'EXTRACT(YEAR FROM v.fecha)' : 'YEAR(v.fecha)';
        $uds = $this->pg ? 'SUM(v.cantidad)::int' : 'SUM(v.cantidad)';
        $grupo = $this->pg
            ? 'p.id, p.nombre, EXTRACT(MONTH FROM v.fecha)'
            : 'p.id, MONTH(v.fecha)';
        $sql = "SELECT p.id, p.nombre,
                       {$mes} AS mes,
                       {$uds} AS unidades
                FROM ventas v
                JOIN productos p ON p.id = v.producto_id AND p.activo = {$activo}
                WHERE {$anioSql} = :anio
                  AND p.id IN (SELECT id FROM (
                        SELECT v2.producto_id AS id
                        FROM ventas v2
                        JOIN productos p2 ON p2.id = v2.producto_id AND p2.activo = {$activo}
                        GROUP BY v2.producto_id
                        ORDER BY SUM(v2.cantidad) DESC
                        LIMIT :limite) t)
                GROUP BY {$grupo}
                ORDER BY p.id, mes";
        $st = $this->db->prepare($sql);
        $st->bindValue(':anio', $anio, PDO::PARAM_INT);
        $st->bindValue(':limite', $limite, PDO::PARAM_INT);
        $st->execute();
        return $st->fetchAll();
    }
}
