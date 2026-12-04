import { notificarCambio, escucharCambios } from './sincronizacion.js';

const API = '../api/admin-ventas.php';
const POR_PAGINA = 20;

const $ = (id) => document.getElementById(id);
const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const entero = new Intl.NumberFormat('es-PE');

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

const ENTIDADES = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": '#39' };
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&${ENTIDADES[c]};`);

const estado = {
    ventas: [],
    productos: [],
    anios: [],
    filtros: { anio: '', mes: '', producto_id: '', pagina: 1 },
    paginacion: null,
    primeraCarga: true,
    ultimaCarga: 0,
    modalAbierto: false,
};

let tokenCarga = 0;
let temporizadorAviso;

function avisar(texto, error = false) {
    const el = $('aviso');
    el.textContent = texto;
    el.className = `aviso visible${error ? ' aviso--error' : ''}`;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => el.classList.remove('visible'), 3200);
}

async function llamar(params = '', opciones = {}) {
    const respuesta = await fetch(API + params, { cache: 'no-store', ...opciones });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok || datos.error) throw new Error(datos.error || `HTTP ${respuesta.status}`);
    return datos;
}

function hoy() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fechaCorta(fecha) {
    const [anio, mes, dia] = String(fecha ?? '').slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return esc(fecha);
    return `${String(dia).padStart(2, '0')} ${MESES_CORTOS[mes - 1]} ${anio}`;
}

function consulta() {
    const params = new URLSearchParams();
    const { anio, mes, producto_id, pagina } = estado.filtros;

    if (anio) params.set('anio', anio);
    if (mes) params.set('mes', mes);
    if (producto_id) params.set('producto_id', producto_id);
    params.set('pagina', String(pagina));
    params.set('por_pagina', String(POR_PAGINA));

    return `?${params.toString()}`;
}

function setCargando(activo) {
    const boton = $('btnActualizar');
    boton.disabled = activo;
    boton.querySelector('i')?.classList.toggle('girando', activo);
    $('tablaVentas').setAttribute('aria-busy', String(activo));
}

function renderResumen(resumen) {
    $('resumenRegistros').textContent = entero.format(Number(resumen?.registros ?? 0));
    $('resumenUnidades').textContent = entero.format(Number(resumen?.unidades ?? 0));
    $('resumenMonto').textContent = soles.format(Number(resumen?.monto ?? 0));
}

function renderTabla(ventas) {
    if (!ventas.length) {
        $('tablaVentas').innerHTML = `
            <tr>
                <td colspan="6" class="vacio-tabla">
                    No hay ventas registradas con estos filtros.<br>
                    <span class="panel__sub">Registra una venta o cambia los filtros.</span>
                </td>
            </tr>`;
        return;
    }

    $('tablaVentas').innerHTML = ventas.map((v) => `
        <tr data-id="${v.id}">
            <td class="fecha">${fechaCorta(v.fecha)}</td>
            <td class="producto">
                <strong>${esc(v.producto_nombre)}${Number(v.producto_activo) === 0 ? '<span class="badge-archivado">Archivado</span>' : ''}</strong>
                <span>${esc(v.producto_codigo)}</span>
            </td>
            <td class="num">${entero.format(Number(v.cantidad))}</td>
            <td class="num">${soles.format(Number(v.precio_unitario))}</td>
            <td class="num">${soles.format(Number(v.total))}</td>
            <td class="acciones">
                <div class="acciones__caja">
                    <button class="btn-tabla" type="button" data-accion="editar" aria-label="Editar venta" title="Editar venta">
                        <i class="bi bi-pencil-square"></i>
                    </button>
                    <button class="btn-tabla btn-tabla--peligro" type="button" data-accion="eliminar" aria-label="Eliminar venta" title="Eliminar venta">
                        <i class="bi bi-trash3"></i>
                    </button>
                </div>
            </td>
        </tr>`).join('');
}

function renderPaginacion(paginacion) {
    const { pagina, por_pagina, total, paginas } = paginacion;

    if (!total) {
        $('pagInfo').textContent = 'No hay ventas con estos filtros.';
    } else {
        const desde = (pagina - 1) * por_pagina + 1;
        const hasta = Math.min(pagina * por_pagina, total);
        $('pagInfo').textContent =
            `Mostrando ${entero.format(desde)}–${entero.format(hasta)} de ${entero.format(total)} ventas · Página ${pagina} de ${paginas}`;
    }

    $('btnAnterior').disabled = pagina <= 1;
    $('btnSiguiente').disabled = pagina >= paginas;
}

function llenarFiltros(datos) {
    estado.productos = datos.productos;
    estado.anios = datos.anios;

    const selAnio = $('filtroAnio');
    const anioActual = estado.filtros.anio;
    const anios = datos.anios.map((f) => String(f.anio));
    selAnio.innerHTML =
        '<option value="">Todos los años</option>' +
        (anioActual && !anios.includes(String(anioActual))
            ? `<option value="${esc(anioActual)}">${esc(anioActual)}</option>`
            : '') +
        anios.map((a) => `<option value="${a}">${a}</option>`).join('');
    selAnio.value = anioActual ? String(anioActual) : '';

    const selProducto = $('filtroProducto');
    const productoActual = estado.filtros.producto_id;
    const productos = datos.productos.map((p) => ({
        id: String(p.id),
        etiqueta: `${p.nombre}${Number(p.activo) === 0 ? ' (archivado)' : ''}`,
    }));
    const existeProducto = productos.some((p) => p.id === String(productoActual));

    selProducto.innerHTML =
        '<option value="">Todos los productos</option>' +
        (productoActual && !existeProducto
            ? `<option value="${esc(productoActual)}">Producto #${esc(productoActual)}</option>`
            : '') +
        productos.map((p) => `<option value="${p.id}">${esc(p.etiqueta)}</option>`).join('');
    selProducto.value = productoActual ? String(productoActual) : '';

    estado.filtros.anio = selAnio.value;
    estado.filtros.producto_id = selProducto.value;
}

async function cargar({ silencioso = false } = {}) {
    const token = ++tokenCarga;
    setCargando(true);

    try {
        const datos = await llamar(consulta());
        if (token !== tokenCarga) return; // Descarta una respuesta que llegó tarde.

        estado.ventas = datos.ventas;
        estado.paginacion = datos.paginacion;
        estado.filtros.pagina = datos.paginacion.pagina;
        estado.ultimaCarga = Date.now();

        llenarFiltros(datos);
        renderResumen(datos.resumen);
        renderTabla(datos.ventas);
        renderPaginacion(datos.paginacion);

        $('alertaError').hidden = true;
        if (!silencioso && !estado.primeraCarga) avisar('Ventas actualizadas');
    } catch (error) {
        if (token !== tokenCarga) return;
        console.error(error);
        $('alertaError').hidden = false;
        if (!estado.primeraCarga) avisar('No se pudieron actualizar las ventas.', true);
    } finally {
        if (token === tokenCarga) {
            estado.primeraCarga = false;
            setCargando(false);
        }
    }
}

// Filtros y paginación 
function aplicarFiltros() {
    estado.filtros.anio = $('filtroAnio').value;
    estado.filtros.mes = $('filtroMes').value;
    estado.filtros.producto_id = $('filtroProducto').value;
    estado.filtros.pagina = 1;
    cargar();
}

$('formFiltros').addEventListener('submit', (e) => {
    e.preventDefault();
    aplicarFiltros();
});

['filtroAnio', 'filtroMes', 'filtroProducto'].forEach((id) => {
    $(id).addEventListener('change', aplicarFiltros);
});

$('btnLimpiar').addEventListener('click', () => {
    $('formFiltros').reset();
    estado.filtros = { anio: '', mes: '', producto_id: '', pagina: 1 };
    cargar();
});

$('btnAnterior').addEventListener('click', () => {
    if (estado.filtros.pagina <= 1) return;
    estado.filtros.pagina -= 1;
    cargar();
});

$('btnSiguiente').addEventListener('click', () => {
    if (!estado.paginacion || estado.filtros.pagina >= estado.paginacion.paginas) return;
    estado.filtros.pagina += 1;
    cargar();
});

$('btnActualizar').addEventListener('click', () => cargar());

//Modal: alta y edición 
const modal = $('modalVenta');

function precioBase(id) {
    const producto = estado.productos.find((p) => String(p.id) === String(id));
    return producto ? Number(producto.precio) : NaN;
}

function llenarProductoModal(seleccionado = '') {
    const select = $('vProducto');
    select.innerHTML =
        '<option value="">Selecciona un producto</option>' +
        estado.productos.map((p) => `
            <option value="${p.id}">${esc(p.nombre)}${Number(p.activo) === 0 ? ' (archivado)' : ''}</option>
        `).join('');
    select.value = seleccionado ? String(seleccionado) : '';
}

function actualizarTotal() {
    const cantidad = Number($('vCantidad').value);
    const precio = Number($('vPrecio').value);
    const valido = Number.isFinite(cantidad) && Number.isFinite(precio) && cantidad > 0 && precio >= 0;
    $('vTotal').textContent = valido ? soles.format(cantidad * precio) : '—';
}

function abrirModal(venta = null) {
    if (!venta && estado.productos.length === 0) {
        avisar('Primero agrega una zapatilla en “Administrar zapatillas”.', true);
        return;
    }

    const esEdicion = Boolean(venta);
    const formulario = $('formVenta');
    formulario.reset();

    $('vAccion').value = esEdicion ? 'editar' : 'crear';
    $('vId').value = esEdicion ? venta.id : '';
    $('modalVentaTitulo').textContent = esEdicion ? 'Editar venta' : 'Registrar venta';
    $('btnGuardarVenta').textContent = esEdicion ? 'Guardar cambios' : 'Registrar venta';

    const primerActivo = estado.productos.find((p) => Number(p.activo) === 1) ?? estado.productos[0];
    llenarProductoModal(esEdicion ? venta.producto_id : primerActivo?.id ?? '');

    $('vFecha').value = esEdicion ? String(venta.fecha).slice(0, 10) : hoy();
    $('vCantidad').value = esEdicion ? Number(venta.cantidad) : 1;

    const base = esEdicion ? Number(venta.precio_unitario) : precioBase($('vProducto').value);
    $('vPrecio').value = Number.isFinite(base) ? base.toFixed(2) : '';

    actualizarTotal();
    modal.hidden = false;
    estado.modalAbierto = true;
    $('vProducto').focus();
}

function cerrarModal() {
    modal.hidden = true;
    estado.modalAbierto = false;
}

$('btnNuevaVenta').addEventListener('click', () => abrirModal());
$('modalVentaCerrar').addEventListener('click', cerrarModal);
$('modalVentaCancelar').addEventListener('click', cerrarModal);
modal.addEventListener('click', (e) => {
    if (e.target === modal) cerrarModal();
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) cerrarModal();
});

$('vProducto').addEventListener('change', () => {
    const base = precioBase($('vProducto').value);
    if (Number.isFinite(base)) $('vPrecio').value = base.toFixed(2);
    actualizarTotal();
});

$('vCantidad').addEventListener('input', actualizarTotal);
$('vPrecio').addEventListener('input', actualizarTotal);

$('formVenta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formulario = e.target;

    if (!formulario.checkValidity()) {
        formulario.reportValidity();
        return;
    }

    const esEdicion = $('vAccion').value === 'editar';
    const boton = $('btnGuardarVenta');
    const texto = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Guardando…';

    try {
        await llamar('', { method: 'POST', body: new FormData(formulario) });
        avisar(esEdicion ? 'Venta actualizada' : 'Venta registrada');
        cerrarModal();
        await cargar();
        notificarCambio({ tipo: 'ventas' });
    } catch (error) {
        avisar(error.message, true);
    } finally {
        boton.disabled = false;
        boton.textContent = texto;
    }
});

// Acciones de la tabla
async function eliminarVenta(venta, boton) {
    const detalle = `${fechaCorta(venta.fecha)} · ${venta.producto_nombre}`;
    if (!confirm(`¿Eliminar la venta del ${detalle}?\n\nEl Top 5 y la proyección se recalcularán. Esta acción no se puede deshacer.`)) {
        return;
    }

    boton.disabled = true;
    const datos = new FormData();
    datos.append('accion', 'eliminar');
    datos.append('id', venta.id);

    try {
        await llamar('', { method: 'POST', body: datos });
        avisar('Venta eliminada');
        await cargar();
        notificarCambio({ tipo: 'ventas' });
    } catch (error) {
        avisar(error.message, true);
    } finally {
        boton.disabled = false;
    }
}

$('tablaVentas').addEventListener('click', (e) => {
    const boton = e.target.closest('button[data-accion]');
    if (!boton) return;

    const fila = boton.closest('tr');
    const venta = estado.ventas.find((v) => String(v.id) === fila?.dataset.id);
    if (!venta) return;

    if (boton.dataset.accion === 'editar') abrirModal(venta);
    if (boton.dataset.accion === 'eliminar') eliminarVenta(venta, boton);
});

// Menú lateral en móvil 
const alternar = (abierto) => {
    $('sidebar').classList.toggle('abierto', abierto);
    $('velo').classList.toggle('visible', abierto);
};
$('btnMenu').addEventListener('click', () => alternar(true));
$('velo').addEventListener('click', () => alternar(false));

// Actualización automática 
const recargarSiHaceFalta = () => {
    if (estado.modalAbierto || Date.now() - estado.ultimaCarga < 1500) return;
    cargar({ silencioso: true });
};

escucharCambios(recargarSiHaceFalta);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recargarSiHaceFalta();
});

cargar({ silencioso: true });
