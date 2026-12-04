CREATE TABLE productos (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    codigo      VARCHAR(10)   NOT NULL UNIQUE,
    nombre      VARCHAR(80)   NOT NULL,
    precio      DECIMAL(8,2)  NOT NULL,
    imagen      VARCHAR(255)  NULL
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

INSERT INTO productos (codigo, nombre, precio, imagen) VALUES
('ZAP-001', 'Modelo 01', 289.90, 'modelo01.jpg'),
('ZAP-002', 'Modelo 02', 199.90, 'modelo02.jpg'),
('ZAP-003', 'Modelo 03', 349.90, 'modelo03.jpg'),
('ZAP-004', 'Modelo 04', 259.90, 'modelo04.jpg'),
('ZAP-005', 'Modelo 05', 319.90, 'modelo05.jpg'),
('ZAP-006', 'Modelo 06', 179.90, 'modelo06.jpg'),
('ZAP-007', 'Modelo 07', 229.90, 'modelo07.jpg'),
('ZAP-008', 'Modelo 08', 399.90, 'modelo08.jpg');

-- ~4000 ventas aleatorias entre ene-2024 y nov-2026.
-- Los productos con id bajo se venden más, y las fechas recientes pesan más.
INSERT INTO ventas (producto_id, fecha, cantidad, precio_unitario)
SELECT p.id, d.fecha, 1 + FLOOR(RAND() * 4), p.precio
FROM (
    SELECT
        DATE_ADD('2024-01-01', INTERVAL FLOOR(POW(RAND(), 0.7) * 1065) DAY) AS fecha,
        FLOOR(1 + POW(RAND(), 1.6) * 8) AS pid
    FROM seq_1_to_4000
) d
JOIN productos p ON p.id = d.pid;

-- Total de ventas por mes (será el X e Y del modelo)
SELECT MONTH(fecha) AS mes, SUM(cantidad * precio_unitario) AS total_venta_mes
FROM ventas
GROUP BY MONTH(fecha)
ORDER BY mes;

-- Top 5 productos más vendidos
SELECT p.codigo, p.nombre, SUM(v.cantidad) AS unidades
FROM ventas v
JOIN productos p ON p.id = v.producto_id
GROUP BY p.id
ORDER BY unidades DESC
LIMIT 5;