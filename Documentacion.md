# SoleStats · Documentación

Dashboard de ventas de una tienda de zapatillas. Muestra las ventas de los últimos meses, predice las ventas futuras con una regresión lineal (TensorFlow.js), muestra el top 5 de zapatillas y tiene un panel para administrar las imágenes de los productos.

Cómo funciona, en corto: el navegador abre una página de `public/`, el JavaScript le pide datos a `api/`, y `api/` los saca de la base de datos usando `src/`.

## Cómo está organizado

```
zapatillas/
├── api/       → los PHP que entregan los datos en JSON
├── config/    → la configuración (conexión a la base de datos)
├── public/    → todo lo que ve el usuario (páginas, estilos, scripts, imágenes)
└── src/       → el código PHP que habla con la base de datos
```

## api/

Cada archivo es una dirección a la que el JavaScript le pide datos.

- `ventas-mensuales.php`: devuelve el total vendido en cada mes y año. Con esto se pintan las tarjetas de colores de arriba y se entrena el modelo de predicción.
- `top-productos.php`: devuelve las 5 zapatillas más vendidas (código, nombre, unidades, monto e imagen).
- `ventas-por-producto.php`: devuelve las unidades vendidas por mes de esas 5 zapatillas. Se le pasa el año, por ejemplo `?anio=2026`.
- `admin-productos.php`: lo usa el panel de administración. Lista los productos y sube o quita la imagen de cada uno. Las fotos se guardan en Vercel Blob (`src/BlobStorage.php`) cuando está desplegado, y en `public/img/` cuando se corre en XAMPP.

## config/

- `database.php`: los datos para conectarse a MySQL (servidor, nombre de la base, usuario y clave). Si algo falla con la base de datos, empieza por aquí.

## src/

- `Database.php`: abre la conexión a MySQL con los datos de `config/`.
- `VentaRepository.php`: aquí están las consultas SQL de las ventas (ventas por mes, top de productos, ventas por producto). Si quieres cambiar qué se calcula, por ejemplo un top 10 en vez de top 5, se toca aquí y en el `api/` que lo llama.

## public/

Lo que se abre en el navegador.

- `index.html`: el dashboard principal (tarjetas, proyección de ventas, top 5 y ventas por producto).
- `admin.html`: el panel para administrar las zapatillas.

### public/css/

- `estilos.css`: el diseño base. Arriba, en `:root`, están las variables de colores y tamaños.
- `tema.css`: el tema claro y oscuro, el botón para cambiarlo y el carrusel del top 5.
- `admin.css`: los estilos del panel de administración.

### public/js/

- `prediccion.js`: el cerebro del dashboard. Pide los datos, entrena el modelo, calcula la predicción y dibuja todos los gráficos, las tarjetas y el top 5.
- `tema.js`: guarda y cambia el tema claro/oscuro y mueve las flechas del carrusel.
- `admin.js`: hace funcionar el panel de administración (mostrar productos, subir y quitar imágenes).

### public/img/

- Las fotos de las zapatillas. Las originales son `modelo01.svg` ... `modelo08.svg`. Las que se suben desde el panel van a Vercel Blob.

## Si quieres cambiar algo, ve aquí

| Quiero cambiar... | Archivo |
| Los colores del diseño | `public/css/estilos.css` (variables de `:root`) |
| El tema claro u oscuro | `public/css/tema.css` |
| Los textos o secciones del dashboard | `public/index.html` |
| El modelo de predicción o los gráficos | `public/js/prediccion.js` |
| La base de datos | Variable `DATABASE_URL` en Vercel (o `config/database.php` en local) |
| Una consulta SQL de ventas | `src/VentaRepository.php` |
| La imagen de una zapatilla | Panel `admin.html` |

## Despliegue en Vercel

La app está desplegada en **https://solestats.vercel.app** y el repo `RonsPt/Grupo06` está conectado: cada `push` a `main` despliega automáticamente.

- **Runtime**: `vercel.json` usa `vercel-php@0.9.0` (runtime comunitario, PHP 8.5) para los 5 archivos de `api/`.
- **Base de datos**: Neon (Postgres, plan gratuito) conectado al proyecto desde el Marketplace de Vercel. Vercel inyecta `DATABASE_URL`; `src/Database.php` la usa y añade el `endpoint` que exige Neon para SNI. Los datos se cargaron con `Zapatillasbd_postgres.sql` (8 productos y 4000 ventas).
- **Fotos**: store `soles-images` de Vercel Blob, con `BLOB_READ_WRITE_TOKEN`. La URL devuelta se guarda en `productos.imagen` y el JS la muestra directamente.
- **Frontend**: Vercel sirve `public/` en la raíz; los HTML siguen llamando a `../api/*.php`, que resuelve a `/api/*.php`.

En local se puede seguir usando XAMPP: al no existir `DATABASE_URL`, el código cae a MySQL con `config/database.php`, y las fotos subidas se guardan en `public/img/`. El esquema MySQL está en `Zapatillasbd.sql`.