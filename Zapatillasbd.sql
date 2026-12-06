-- SoleStats · esquema y datos de ejemplo
-- Compatible con MySQL 8 y TiDB Cloud Serverless (MySQL-compatible).
-- Antes: usaba seq_1_to_4000 (MariaDB) y le faltaban columnas a productos.

CREATE TABLE productos (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    codigo      VARCHAR(10)   NOT NULL UNIQUE,
    nombre      VARCHAR(80)   NOT NULL,
    precio      DECIMAL(8,2)  NOT NULL,
    imagen      VARCHAR(255)  NULL,
    stock       INT UNSIGNED  NOT NULL DEFAULT 0,
    tallas      VARCHAR(40)   NULL,
    descripcion VARCHAR(1000) NULL,
    activo      TINYINT(1)    NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE ventas (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    producto_id     INT UNSIGNED  NOT NULL,
    fecha           DATE          NOT NULL,
    cantidad        SMALLINT UNSIGNED NOT NULL,
    precio_unitario DECIMAL(8,2)  NOT NULL,
    CONSTRAINT fk_ventas_producto FOREIGN KEY (producto_id) REFERENCES productos(id),
    INDEX idx_ventas_fecha (fecha),
    INDEX idx_ventas_producto_fecha (producto_id, fecha)
) ENGINE=InnoDB;

INSERT INTO productos (codigo, nombre, precio, imagen, stock, tallas, descripcion, activo) VALUES
('ZAP-001', 'Modelo 01', 289.90, 'modelo01.svg', 18, '38-42', 'Zapatilla urbana de suela ligera.', 1),
('ZAP-002', 'Modelo 02', 199.90, 'modelo02.svg', 24, '37-41', 'Clásico diario con plantilla acolchada.', 1),
('ZAP-003', 'Modelo 03', 349.90, 'modelo03.svg', 12, '39-44', 'Running de amortiguación alta.', 1),
('ZAP-004', 'Modelo 04', 259.90, 'modelo04.svg', 20, '36-41', 'Casual de materiales transpirables.', 1),
('ZAP-005', 'Modelo 05', 319.90, 'modelo05.svg',  9, '38-43', 'Edición especial con detalles reflectantes.', 1),
('ZAP-006', 'Modelo 06', 179.90, 'modelo06.svg', 30, '37-42', 'Ligera y cómoda para el día a día.', 1),
('ZAP-007', 'Modelo 07', 229.90, 'modelo07.svg', 15, '39-43', 'Trail con suela de alto agarre.', 1),
('ZAP-008', 'Modelo 08', 399.90, 'modelo08.svg',  7, '40-45', 'Modelo premium de competición.', 1);

-- ~4000 ventas aleatorias entre ene-2024 y nov-2026.
-- Se generan con una tabla de dígitos (10 x 10 x 10 x 10) en vez de seq_1_to_4000,
-- que solo existe en MariaDB.
INSERT INTO ventas (producto_id, fecha, cantidad, precio_unitario)
SELECT p.id, d.fecha, 1 + FLOOR(RAND() * 4), p.precio
FROM (
    SELECT
        DATE_ADD('2024-01-01', INTERVAL FLOOR(POW(RAND(), 0.7) * 1065) DAY) AS fecha,
        FLOOR(1 + POW(RAND(), 1.6) * 8) AS pid
    FROM (
        SELECT (d4.n * 1000 + d3.n * 100 + d2.n * 10 + d1.n + 1) AS n
        FROM (SELECT 0 AS n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) d1
        CROSS JOIN (SELECT 0 AS n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) d2
        CROSS JOIN (SELECT 0 AS n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) d3
        CROSS JOIN (SELECT 0 AS n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) d4
        WHERE d4.n = 0 AND d3.n < 4
    ) seq
) d
JOIN productos p ON p.id = d.pid;

-- Comprobaciones rápidas (opcionales):
-- SELECT MONTH(fecha) AS mes, SUM(cantidad * precio_unitario) AS total FROM ventas GROUP BY mes ORDER BY mes;
-- SELECT p.codigo, p.nombre, SUM(v.cantidad) AS unidades FROM ventas v JOIN productos p ON p.id = v.producto_id GROUP BY p.id ORDER BY unidades DESC LIMIT 5;
