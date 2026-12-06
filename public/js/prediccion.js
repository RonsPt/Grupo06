/* ===========================================================================
 *  SoleStats · Dashboard de ventas de una tienda de zapatillas
 *
 *  Parte 1: predicción de ventas mensuales (regresión lineal simple, TensorFlow.js)
 *  Parte 2: dashboard (KPIs, top 5 de productos y ventas mensuales por producto)
 *
 *  Los datos llegan como JSON desde la carpeta api/ (PHP + MySQL).
 * ======================================================================== */

import { escucharCambios } from './sincronizacion.js';

// ─── Configuración ──────────────────────────────────────────────────────────
const API = {
    ventasMensuales: '../api/ventas-mensuales.php',
    topProductos: '../api/top-productos.php',
    ventasPorProducto: (anio) => `../api/ventas-por-producto.php?anio=${anio}`,
};

const RUTA_IMAGENES = 'img/';
const origenImagen = (nombre) => (!nombre ? null
    : /^https?:\/\//i.test(nombre) ? nombre
    : `${RUTA_IMAGENES}${encodeURIComponent(nombre)}`);
const EPOCAS = 300;
const TASA_APRENDIZAJE = 0.1;

const MESES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const PALETA = ['#6c63ff', '#22d3ee', '#fbbf24', '#fb7185', '#34d399'];
const TIPOS_SPARKLINE = ['linea', 'linea', 'area', 'barras'];

// ─── Utilidades ─────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const numero = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const entero = new Intl.NumberFormat('es-PE');
const tresDecimales = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const compacto = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 });

const media = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const desviacion = (v) => {
    const m = media(v);
    return Math.sqrt(media(v.map((x) => (x - m) ** 2))) || 1;
};
const variacion = (actual, previo) => (previo ? ((actual - previo) / previo) * 100 : null);

const esc = (texto) =>
    String(texto ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);

async function obtenerJSON(url) {
    const respuesta = await fetch(url, { cache: 'no-store' });
    if (!respuesta.ok) throw new Error(`${url} → HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    if (datos?.error) throw new Error(datos.error);
    return datos;
}

/** Anima un valor numérico dentro de un elemento (con easing). */
function animarValor(el, hasta, formato = (n) => soles.format(n), duracion = 450) {
    cancelAnimationFrame(el.rafId);
    const desde = Number(el.dataset.valor ?? hasta);
    el.dataset.valor = hasta;
    const inicio = performance.now();

    const paso = (ahora) => {
        const k = Math.min((ahora - inicio) / duracion, 1);
        const suavizado = 1 - (1 - k) ** 3;
        el.textContent = formato(desde + (hasta - desde) * suavizado);
        if (k < 1) el.rafId = requestAnimationFrame(paso);
    };
    el.rafId = requestAnimationFrame(paso);
}

function htmlDelta(valor, contexto = '') {
    if (valor === null) return '<span class="delta">Sin mes anterior</span>';
    const sube = valor >= 0;
    return `<span class="delta ${sube ? 'delta--sube' : 'delta--baja'}">
                <i class="bi bi-arrow-${sube ? 'up' : 'down'}-right"></i>${Math.abs(valor).toFixed(1)}%
            </span> ${esc(contexto)}`;
}

/** Zapatilla vectorial de respaldo cuando no existe la imagen del producto. */
function zapatillaPlaceholder(color) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110">
        <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#ffffff" stop-opacity=".85"/></linearGradient></defs>
        <path d="M14 74c0-10 8-14 20-17l26-30c6-7 14-8 21-3l14 11c10 6 28 9 46 18 10 5 13 14 8 22H22c-6 0-8-1-8-1z" fill="url(#g)"/>
        <rect x="10" y="75" width="140" height="13" rx="6.5" fill="#0b0e1a" opacity=".55"/>
        <path d="M62 40l12 12M76 34l12 12" stroke="#0b0e1a" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ─── Modelo: regresión lineal simple (y = w·x + b) ──────────────────────────
/**
 * Se normalizan X e Y (puntaje z) para que el descenso de gradiente converja de
 * forma estable. Las predicciones se devuelven siempre en soles.
 */
class RegresionLinealSimple {
    #modelo = null;
    #x = null;
    #y = null;

    async entrenar(puntos) {
        const xs = puntos.map((p) => p.mes);
        const ys = puntos.map((p) => p.total_venta_mes);

        this.#x = { m: media(xs), s: desviacion(xs) };
        this.#y = { m: media(ys), s: desviacion(ys) };

        const entradas = tf.tensor2d(xs.map((v) => [(v - this.#x.m) / this.#x.s]));
        const salidas = tf.tensor2d(ys.map((v) => [(v - this.#y.m) / this.#y.s]));

        this.#modelo?.dispose();
        this.#modelo = tf.sequential({
            layers: [tf.layers.dense({
                units: 1,
                inputShape: [1],
                // Inicialización fija para que las métricas sean estables entre recargas.
                kernelInitializer: 'zeros',
                biasInitializer: 'zeros',
            })],
        });
        this.#modelo.compile({ optimizer: tf.train.adam(TASA_APRENDIZAJE), loss: 'meanSquaredError' });

        await this.#modelo.fit(entradas, salidas, {
            epochs: EPOCAS,
            batchSize: xs.length,
            shuffle: false,
            verbose: 0,
        });

        entradas.dispose();
        salidas.dispose();

        // Métricas en unidades originales (soles)
        const errores = xs.map((x, i) => (this.predecir(x) - ys[i]) ** 2);
        const mse = media(errores);
        const ssTotal = ys.reduce((acc, y) => acc + (y - this.#y.m) ** 2, 0);

        return {
            mse,
            rmse: Math.sqrt(mse),
            r2: ssTotal === 0 ? 0 : 1 - errores.reduce((a, b) => a + b, 0) / ssTotal,
            pendiente: this.predecir(2) - this.predecir(1),
        };
    }

    predecir(mes) {
        return tf.tidy(() => {
            const entrada = tf.tensor2d([[(mes - this.#x.m) / this.#x.s]]);
            const salida = this.#modelo.predict(entrada).dataSync()[0];
            return salida * this.#y.s + this.#y.m;
        });
    }
}

// ─── Chart.js: configuración global ─────────────────────────────────────────
function configurarChartJs() {
    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Object.assign(Chart.defaults.plugins.tooltip, {
        backgroundColor: '#0b0e1a',
        borderColor: 'rgba(255, 255, 255, .12)',
        borderWidth: 1,
        padding: 12,
        cornerRadius: 10,
        titleColor: '#e8ebff',
        bodyColor: '#c9d0f2',
    });
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
}

/** Líneas guía punteadas desde el punto de la predicción hacia los ejes. */
const guiaPrediccion = {
    id: 'guiaPrediccion',
    afterDatasetsDraw(chart) {
        const indice = chart.data.datasets.findIndex((d) => d.clave === 'prediccion');
        const punto = indice >= 0 ? chart.getDatasetMeta(indice).data[0] : null;
        if (!punto) return;

        const { ctx, chartArea: { left, bottom } } = chart;
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(34, 211, 238, .55)';
        ctx.beginPath();
        ctx.moveTo(punto.x, punto.y);
        ctx.lineTo(punto.x, bottom);
        ctx.moveTo(punto.x, punto.y);
        ctx.lineTo(left, punto.y);
        ctx.stroke();
        ctx.restore();
    },
};

// ─── KPIs de los últimos 4 meses ────────────────────────────────────────────
function dibujarSparkline(canvas, valores, tipo) {
    const barras = tipo === 'barras';
    const lineal = tipo === 'linea';

    return new Chart(canvas, {
        type: barras ? 'bar' : 'line',
        data: {
            labels: valores.map((_, i) => i + 1),
            datasets: [{
                data: valores,
                borderColor: 'rgba(255, 255, 255, .92)',
                backgroundColor: barras ? 'rgba(255, 255, 255, .55)' : 'rgba(255, 255, 255, .22)',
                fill: tipo === 'area',
                tension: 0.4,
                borderWidth: 2,
                borderRadius: 4,
                pointRadius: lineal ? 3 : 0,
                pointBackgroundColor: '#ffffff',
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            events: [],
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: { x: { display: false }, y: { display: false, min: barras ? 0 : undefined } },
            layout: { padding: { top: 6, bottom: lineal ? 8 : 0, left: lineal ? 16 : 0, right: lineal ? 16 : 0 } },
        },
    });
}

function renderKpis(puntos) {
    const ultimos = puntos.slice(-4);
    const desplazamiento = puntos.length - ultimos.length;

    $('kpis').querySelectorAll('canvas').forEach((canvas) => Chart.getChart(canvas)?.destroy());

    $('kpis').innerHTML = ultimos.map((p, i) => {
        const posicion = desplazamiento + i;
        const cambio = variacion(p.total_venta_mes, puntos[posicion - 1]?.total_venta_mes);
        return `
            <div class="col-6 col-xl-3">
                <article class="kpi kpi--${i + 1}">
                    <header class="kpi__cabecera">
                        <span class="kpi__mes">${esc(MESES[p.mes - 1])}</span>
                        <span class="kpi__anio">${esc(p.anio)}</span>
                    </header>
                    <div class="kpi__valor">${soles.format(p.total_venta_mes)}</div>
                    <div class="kpi__delta">${htmlDelta(cambio, 'vs. mes anterior')}</div>
                    <div class="kpi__spark"><canvas></canvas></div>
                </article>
            </div>`;
    }).join('');

    document.querySelectorAll('.kpi__spark canvas').forEach((canvas, i) => {
        const posicion = desplazamiento + i;
        const serie = puntos
            .slice(Math.max(0, posicion - 5), posicion + 1)
            .map((p) => p.total_venta_mes);
        dibujarSparkline(canvas, serie, TIPOS_SPARKLINE[i]);
    });
}

// ─── Top 5 de productos ─────────────────────────────────────────────────────
function renderTopProductos(top) {
    if (!top.length) {
        $('topProductos').innerHTML = '<p class="vacio-top">No hay productos activos con ventas registradas.</p>';
        return;
    }

    const totalTop = top.reduce((acc, p) => acc + p.unidades, 0) || 1;

    $('topProductos').innerHTML = top.map((p, i) => {
        const color = PALETA[i % PALETA.length];
        const porcentaje = (p.unidades / totalTop) * 100;
        const origen = origenImagen(p.imagen) || zapatillaPlaceholder(color);

        return `
            <div class="col">
                <article class="top-card" style="--c: ${color}">
                    <span class="top-card__rank">#${i + 1}</span>
                    <h3 class="top-card__nombre">${esc(p.nombre)}</h3>
                    <p class="top-card__dato"><strong>${entero.format(p.unidades)}</strong> uds · ${porcentaje.toFixed(0)}%</p>
                    <div class="barra"><span style="width: ${porcentaje.toFixed(1)}%"></span></div>
                    <div class="top-card__img">
                        <img src="${origen}" alt="${esc(p.nombre)}" loading="lazy" data-color="${color}">
                    </div>
                    <p class="top-card__pie"><span>${esc(p.codigo)}</span><strong>${soles.format(p.monto)}</strong></p>
                </article>
            </div>`;
    }).join('');

    // Si la imagen no existe en public/img/, se muestra la zapatilla vectorial.
    $('topProductos').querySelectorAll('img').forEach((img) => {
        img.addEventListener('error', () => { img.src = zapatillaPlaceholder(img.dataset.color); }, { once: true });
    });
}

// ─── Gráfico de proyección (curvas / dispersión / por año) ──────────────────
function crearDatasetsProyeccion(vista, puntos, modelo, mes) {
    const recta = {
        clave: 'recta',
        label: 'Recta de regresión',
        data: [0.5, 12.5].map((x) => ({ x, y: modelo.predecir(x) })),
        showLine: true,
        borderColor: '#8b84ff',
        borderWidth: 3,
        borderDash: vista === 'anio' ? [8, 6] : [],
        pointRadius: 0,
        order: 1,
    };

    const prediccion = {
        clave: 'prediccion',
        label: 'Predicción',
        data: [{ x: mes, y: modelo.predecir(mes) }],
        backgroundColor: '#22d3ee',
        borderColor: '#ffffff',
        borderWidth: 2,
        pointRadius: 9,
        pointHoverRadius: 11,
        order: 0,
    };

    if (vista === 'curva') {
        const promedio = MESES.map((_, i) => {
            const v = puntos.filter((p) => p.mes === i + 1).map((p) => p.total_venta_mes);
            return v.length ? { x: i + 1, y: media(v) } : null;
        }).filter(Boolean);
        const anioActual = Math.max(...puntos.map((p) => p.anio));
        const estimado = modelo.predecir(mes);
        return [
            { clave: 'promedio', label: 'Promedio histórico', data: promedio, showLine: true, tension: 0.4, fill: 'origin',
              borderColor: '#4f8cff', backgroundColor: 'rgba(150, 158, 180, .18)', borderWidth: 2, pointRadius: 0, order: 3 },
            { clave: 'actual', label: String(anioActual), showLine: true, tension: 0.4, borderColor: '#3fb68b', borderWidth: 2, pointRadius: 0, order: 2,
              data: puntos.filter((p) => p.anio === anioActual).map((p) => ({ x: p.mes, y: p.total_venta_mes })) },
            { clave: 'estimado', label: 'Venta estimada', data: [{ x: 0.5, y: estimado }, { x: 12.5, y: estimado }],
              showLine: true, borderColor: '#ef4444', borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0, order: 1 },
            prediccion,
        ];
    }

    if (vista === 'anio') {
        const anios = [...new Set(puntos.map((p) => p.anio))];
        const series = anios.map((anio, i) => ({
            clave: `anio-${anio}`,
            label: String(anio),
            data: puntos.filter((p) => p.anio === anio).map((p) => ({ x: p.mes, y: p.total_venta_mes })),
            showLine: true,
            tension: 0.35,
            borderColor: PALETA[i % PALETA.length],
            backgroundColor: PALETA[i % PALETA.length],
            borderWidth: 2,
            pointRadius: 3,
            order: 2,
        }));
        return [...series, recta, prediccion];
    }

    return [
        {
            clave: 'historico',
            label: 'Ventas históricas',
            data: puntos.map((p) => ({ x: p.mes, y: p.total_venta_mes })),
            backgroundColor: 'rgba(160, 170, 205, .8)',
            pointRadius: 4,
            order: 2,
        },
        recta,
        prediccion,
    ];
}

function crearGraficoProyeccion(puntos, modelo, mesInicial, vistaInicial = 'curva') {
    const estadoGrafico = { vista: vistaInicial, mes: mesInicial };

    const grafico = new Chart($('graficoProyeccion'), {
        type: 'scatter',
        data: { datasets: crearDatasetsProyeccion(estadoGrafico.vista, puntos, modelo, estadoGrafico.mes) },
        plugins: [guiaPrediccion],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'nearest', intersect: true },
            scales: {
                x: {
                    min: 0.5,
                    max: 12.5,
                    title: { display: true, text: 'NÚMERO DE MES' },
                    ticks: {
                        stepSize: 1,
                        callback: (v) => (Number.isInteger(v) && v >= 1 && v <= 12 ? [v, MESES_CORTOS[v - 1]] : ''),
                    },
                },
                y: {
                    title: { display: true, text: 'TOTAL VENTA (S/)' },
                    ticks: { callback: (v) => `S/ ${compacto.format(v)}` },
                },
            },
            plugins: {
                legend: { position: 'bottom' },
                tooltip: {
                    filter: (item) => !['recta', 'estimado'].includes(item.dataset.clave),
                    callbacks: {
                        title: (items) => `${MESES[Math.round(items[0].parsed.x) - 1] ?? ''} (mes ${numero.format(items[0].parsed.x)})`,
                        label: (c) => ` ${c.dataset.label}: ${soles.format(c.parsed.y)}`,
                    },
                },
            },
        },
    });

    return {
        actualizar(cambios) {
            Object.assign(estadoGrafico, cambios);
            grafico.data.datasets = crearDatasetsProyeccion(estadoGrafico.vista, puntos, modelo, estadoGrafico.mes);
            grafico.update();
        },
        destruir() {
            grafico.destroy();
        },
    };
}

// ─── Gráfico de ventas mensuales por producto ───────────────────────────────
let graficoProductos = null;
let tokenVentas = 0;

async function actualizarVentasPorProducto(anio, top) {
    const token = ++tokenVentas;
    const filas = await obtenerJSON(API.ventasPorProducto(anio));
    if (token !== tokenVentas) return; // Descarta una respuesta que llegó tarde.

    const porProducto = new Map();
    for (const fila of filas) {
        const unidades = porProducto.get(fila.id) ?? Array(12).fill(0);
        unidades[fila.mes - 1] = fila.unidades;
        porProducto.set(fila.id, unidades);
    }

    const datasets = top.map((producto, i) => ({
        label: producto.nombre,
        data: porProducto.get(producto.id) ?? Array(12).fill(0),
        borderColor: PALETA[i % PALETA.length],
        backgroundColor: PALETA[i % PALETA.length],
        tension: 0.4,
        borderWidth: 2.5,
        pointRadius: 3,
        pointHoverRadius: 6,
    }));

    if (graficoProductos) {
        graficoProductos.data.datasets = datasets;
        graficoProductos.update();
        return;
    }

    graficoProductos = new Chart($('graficoProductos'), {
        type: 'line',
        data: { labels: MESES_CORTOS, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: { beginAtZero: true, title: { display: true, text: 'UNIDADES VENDIDAS' } },
                x: { grid: { display: false } },
            },
            plugins: {
                legend: { position: 'bottom' },
                tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${entero.format(c.parsed.y)} uds` } },
            },
        },
    });
}

// ─── Interfaz ───────────────────────────────────────────────────────────────
let temporizadorAviso = null;
let temporizadorRecarga = null;
let graficoProyeccion = null;

const estado = {
    puntos: [],
    top: [],
    modelo: null,
    metricas: null,
    anio: null,
    mes: null,
    vista: 'curva',
    cargando: false,
    primeraCarga: true,
    ultimaCarga: 0,
};

function mostrarError(error, fatal = true) {
    console.error(error);
    if (fatal) $('alertaError').hidden = false;
}

function avisar(texto, error = false) {
    const el = $('aviso');
    if (!el) return;
    el.textContent = texto;
    el.className = `aviso visible${error ? ' aviso--error' : ''}`;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => el.classList.remove('visible'), 3200);
}

function setCargando(activo) {
    const boton = $('btnActualizar');
    if (!boton) return;
    boton.disabled = activo;
    boton.querySelector('i')?.classList.toggle('girando', activo);
}

function actualizarTimestamp() {
    const el = $('ultimaActualizacion');
    if (!el) return;
    el.textContent = `Datos actualizados a las ${new Date().toLocaleTimeString('es-PE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    })}`;
}

function llenarSelectorMeses(mesInicial) {
    const select = $('selectMes');
    select.innerHTML = MESES.map((nombre, i) => `<option value="${i + 1}">${nombre}</option>`).join('');
    select.value = String(mesInicial);
    select.disabled = false;
}

function llenarSelectorAnios(puntos, preferido = null) {
    const anios = [...new Set(puntos.map((p) => p.anio))].sort((a, b) => b - a);
    const select = $('selectAnio');
    select.innerHTML = anios.map((a) => `<option value="${a}">${a}</option>`).join('');
    select.disabled = false;
    const elegido = preferido && anios.includes(Number(preferido)) ? Number(preferido) : anios[0];
    select.value = String(elegido);
    return elegido;
}

function mostrarEstimado(modelo, mes, ultimo) {
    const estimado = modelo.predecir(mes);
    animarValor($('valorEstimado'), estimado);
    $('mesEstimado').textContent = MESES[mes - 1];
    $('deltaEstimado').innerHTML = htmlDelta(
        variacion(estimado, ultimo.total_venta_mes),
        `vs. ${MESES[ultimo.mes - 1]} ${ultimo.anio}`,
    );
}

function mostrarMetricas({ mse, rmse, r2, pendiente }, cantidad) {
    $('mse').textContent = numero.format(mse);
    $('rmse').textContent = soles.format(rmse);
    $('r2').textContent = tresDecimales.format(r2);
    $('pendiente').textContent = `${pendiente >= 0 ? '+' : '−'}${soles.format(Math.abs(pendiente))}`;
    $('cantidadDatos').textContent = cantidad;
    $('epocas').textContent = EPOCAS;
}

function configurarMenuLateral() {
    const sidebar = $('sidebar');
    const velo = $('velo');
    const alternar = (abierto) => {
        sidebar.classList.toggle('abierto', abierto);
        velo.classList.toggle('visible', abierto);
    };

    $('btnMenu').addEventListener('click', () => alternar(true));
    velo.addEventListener('click', () => alternar(false));

    document.querySelectorAll('.menu__enlace').forEach((enlace) => {
        enlace.addEventListener('click', () => {
            document.querySelectorAll('.menu__enlace').forEach((e) => e.classList.remove('activo'));
            enlace.classList.add('activo');
            alternar(false);
        });
    });
}

//  Carga y actualización del dashboard 
async function cargarDashboard({ silencioso = false } = {}) {
    if (estado.cargando) return;
    estado.cargando = true;
    setCargando(true);

    try {
        const [puntos, top] = await Promise.all([
            obtenerJSON(API.ventasMensuales),
            obtenerJSON(API.topProductos),
        ]);

        if (!Array.isArray(puntos) || puntos.length < 2) {
            throw new Error('No hay suficientes datos históricos para entrenar el modelo.');
        }

        estado.puntos = puntos;
        estado.top = top;
        estado.ultimaCarga = Date.now();

        // Parte 2: KPIs, Top 5 y ventas por producto
        renderKpis(puntos);
        renderTopProductos(top);

        const anio = llenarSelectorAnios(puntos, estado.anio);
        estado.anio = anio;
        await actualizarVentasPorProducto(anio, top);

        // Parte 1: entrenamiento y proyección
        const modelo = new RegresionLinealSimple();
        const metricas = await modelo.entrenar(puntos);
        estado.modelo = modelo;
        estado.metricas = metricas;

        const ultimo = puntos.at(-1);
        const mes = estado.mes ?? ((ultimo.mes % 12) + 1);
        estado.mes = mes;

        llenarSelectorMeses(mes);
        graficoProyeccion?.destruir();
        graficoProyeccion = crearGraficoProyeccion(puntos, modelo, mes, estado.vista);
        mostrarMetricas(metricas, puntos.length);
        mostrarEstimado(modelo, mes, ultimo);
        actualizarTimestamp();

        $('alertaError').hidden = true;
        if (!silencioso && !estado.primeraCarga) avisar('Datos actualizados');
    } catch (error) {
        mostrarError(error, estado.puntos.length === 0);
        if (estado.puntos.length > 0) avisar('No se pudieron actualizar los datos.', true);
    } finally {
        estado.cargando = false;
        estado.primeraCarga = false;
        setCargando(false);
    }
}

function configurarEventos() {
    $('selectAnio').addEventListener('change', (e) => {
        const anio = Number(e.target.value);
        estado.anio = anio;
        actualizarVentasPorProducto(anio, estado.top).catch((error) => {
            mostrarError(error, false);
            avisar('No se pudieron cargar las ventas del año.', true);
        });
    });

    $('selectMes').addEventListener('change', (e) => {
        if (!estado.modelo || !estado.puntos.length) return;
        const mes = Number(e.target.value);
        estado.mes = mes;
        mostrarEstimado(estado.modelo, mes, estado.puntos.at(-1));
        graficoProyeccion?.actualizar({ mes });
    });

    document.querySelectorAll('[data-vista]').forEach((boton) => {
        boton.addEventListener('click', () => {
            document.querySelectorAll('[data-vista]').forEach((b) => b.classList.remove('activo'));
            boton.classList.add('activo');
            estado.vista = boton.dataset.vista;
            graficoProyeccion?.actualizar({ vista: estado.vista });
        });
    });

    $('btnActualizar')?.addEventListener('click', () => cargarDashboard());

    const recargarSiHaceFalta = () => {
        if (Date.now() - estado.ultimaCarga < 1500) return;
        clearTimeout(temporizadorRecarga);
        temporizadorRecarga = setTimeout(() => cargarDashboard({ silencioso: true }), 250);
    };

    escucharCambios(recargarSiHaceFalta);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) recargarSiHaceFalta();
    });
}

// Arranque 
async function iniciar() {
    configurarChartJs();
    configurarMenuLateral();
    configurarEventos();
    await cargarDashboard({ silencioso: true });
}

iniciar();