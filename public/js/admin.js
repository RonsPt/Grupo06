import { notificarCambio, escucharCambios } from './sincronizacion.js';

const API = '../api/admin-productos.php';
const RUTA_IMAGENES = 'img/';
const $ = (id) => document.getElementById(id);
const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

const ENTIDADES = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": '#39' };
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&${ENTIDADES[c]};`);
const comoTexto = (v) => (v === null || v === undefined ? '' : String(v));

const sinImagen = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110"><path d="M14 74c0-10 8-14 20-17l26-30c6-7 14-8 21-3l14 11c10 6 28 9 46 18 10 5 13 14 8 22H22c-6 0-8-1-8-1z" fill="#8f99c2" opacity=".35"/></svg>');

let productos = [];
let temporizador;
let cargando = false;
let ultimaCarga = 0;

function aviso(texto, error = false) {
    const el = $('aviso');
    el.textContent = texto;
    el.className = `aviso visible${error ? ' aviso--error' : ''}`;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => el.classList.remove('visible'), 3200);
}

async function llamar(opciones = {}, params = '') {
    const respuesta = await fetch(API + params, { cache: 'no-store', ...opciones });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok || datos.error) throw new Error(datos.error || `HTTP ${respuesta.status}`);
    return datos;
}

const origen = (p) => {
    const imagen = comoTexto(p.imagen);
    if (!imagen) return sinImagen;
    return /^https?:\/\//i.test(imagen) ? imagen : `${RUTA_IMAGENES}${encodeURIComponent(imagen)}`;
};

// Tarjetas del catálogo 
function tarjeta(p) {
    const descripcion = comoTexto(p.descripcion).trim();
    const tallas      = comoTexto(p.tallas).trim();
    const stock       = Number(p.stock ?? 0);
    const ventas      = Number(p.ventas ?? 0);
    const archivado   = Number(p.activo) === 0;

    const acciones = archivado
        ? `<button class="btn-app btn-app--primario" type="button" data-accion="restaurar"><i class="bi bi-arrow-counterclockwise"></i> Restaurar</button>`
        : `<button class="btn-app btn-app--primario" type="button" data-accion="editar"><i class="bi bi-pencil-square"></i> Editar</button>
           <button class="btn-app" type="button" data-accion="subir">${p.imagen ? 'Cambiar foto' : 'Subir foto'}</button>
           ${ventas > 0
               ? '<button class="btn-app btn-app--peligro" type="button" data-accion="archivar"><i class="bi bi-archive"></i> Archivar</button>'
               : '<button class="btn-app btn-app--peligro" type="button" data-accion="eliminar"><i class="bi bi-trash3"></i> Eliminar</button>'}`;

    return `
        <article class="prod${archivado ? ' prod--archivado' : ''}" data-id="${p.id}">
            <div class="prod__img">
                <img src="${origen(p)}" alt="${esc(p.nombre)}" loading="lazy">
                <span class="prod__stock${stock > 0 ? '' : ' prod__stock--agotado'}">${stock} uds</span>
                ${archivado ? '<span class="prod__estado">Archivado</span>' : ''}
            </div>
            <span class="prod__cod">${esc(p.codigo)}</span>
            <h3 class="prod__nombre">${esc(p.nombre)}</h3>
            <span class="prod__precio">${soles.format(Number(p.precio))}</span>
            <span class="prod__ventas"><i class="bi bi-receipt"></i><strong>${ventas}</strong> ventas registradas</span>
            <p class="prod__desc">${descripcion ? esc(descripcion) : '<em>Sin descripción todavía</em>'}</p>
            <span class="prod__tallas"><i class="bi bi-rulers"></i>${esc(tallas || 'Tallas no informadas')}</span>
            <div class="prod__acc">${acciones}</div>
            <input type="file" accept="image/jpeg,image/png,image/webp">
        </article>`;
}

async function cargar() {
    if (cargando) return;
    cargando = true;

    try {
        const verArchivados = $('verArchivados')?.checked;
        productos = await llamar({}, verArchivados ? '?incluir_archivados=1' : '');
        ultimaCarga = Date.now();
        $('alertaError').hidden = true;
        $('listaProductos').innerHTML = productos.length
            ? productos.map(tarjeta).join('')
            : `<p class="vacio">${verArchivados
                ? 'No hay zapatillas registradas.'
                : 'Todavía no hay zapatillas activas. Usa “Agregar zapatilla” o activa “Mostrar archivados”.'}</p>`;
        // Si la imagen referenciada no existe en public/img/, se muestra el placeholder.
        $('listaProductos').querySelectorAll('img').forEach((img) => {
            img.addEventListener('error', () => { img.src = sinImagen; }, { once: true });
        });
    } catch (error) {
        console.error(error);
        $('alertaError').hidden = false;
        $('listaProductos').innerHTML = '';
    } finally {
        cargando = false;
    }
}

/** Deshabilita los botones de una tarjeta mientras se responde. */
async function enviar(tarjetaEl, datos, mensaje) {
    const botones = tarjetaEl.querySelectorAll('button');
    botones.forEach((b) => { b.disabled = true; });
    try {
        await llamar({ method: 'POST', body: datos });
        aviso(mensaje);
        await cargar();
        notificarCambio({ tipo: 'productos' });
    } catch (error) {
        aviso(error.message, true);
        botones.forEach((b) => { b.disabled = false; });
    }
}

// Acciones por tarjeta 
$('listaProductos').addEventListener('click', (e) => {
    const boton = e.target.closest('[data-accion]');
    if (!boton) return;
    const el = boton.closest('.prod');
    const producto = productos.find((p) => String(p.id) === el.dataset.id);
    if (!producto) return;

    switch (boton.dataset.accion) {
        case 'editar':
            abrirModal(producto);
            break;

        case 'subir':
            el.querySelector('input[type="file"]').click();
            break;

        case 'archivar':
            if (confirm(`¿Archivar "${producto.nombre}"? Desaparecerá del catálogo y del Top 5, pero sus ${producto.ventas} ventas se conservarán y podrás restaurarla.`)) {
                const datos = new FormData();
                datos.append('accion', 'archivar');
                datos.append('id', producto.id);
                enviar(el, datos, 'Zapatilla archivada');
            }
            break;

        case 'restaurar': {
            const datos = new FormData();
            datos.append('accion', 'restaurar');
            datos.append('id', producto.id);
            enviar(el, datos, 'Zapatilla restaurada');
            break;
        }

        case 'eliminar':
            if (confirm(`¿Eliminar "${producto.nombre}" del catálogo? Esta acción no se puede deshacer.`)) {
                const datos = new FormData();
                datos.append('accion', 'eliminar');
                datos.append('id', producto.id);
                enviar(el, datos, 'Zapatilla eliminada');
            }
            break;
    }
});

$('listaProductos').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    const el = e.target.closest('.prod');

    if (archivo.size > 3 * 1024 * 1024) {
        e.target.value = '';
        return aviso('La imagen supera los 3 MB.', true);
    }

    const datos = new FormData();
    datos.append('accion', 'subir');
    datos.append('id', el.dataset.id);
    datos.append('imagen', archivo);
    enviar(el, datos, 'Imagen guardada');
});

// Modal: alta y edición 
const modal = $('modalProd');

$('fPreview').addEventListener('error', () => {
    $('fPreview').src = sinImagen;
});

function abrirModal(producto = null) {
    $('formProd').reset();
    $('fAccion').value = producto ? 'editar' : 'crear';
    $('fId').value = producto ? producto.id : '';
    $('modalTitulo').textContent = producto ? 'Editar zapatilla' : 'Agregar zapatilla';

    $('fCodigo').value = producto ? comoTexto(producto.codigo) : '';
    $('fNombre').value = producto ? comoTexto(producto.nombre) : '';
    $('fPrecio').value = producto ? Number(producto.precio).toFixed(2) : '';
    $('fStock').value = producto ? Number(producto.stock ?? 0) : 0;
    $('fTallas').value = producto ? comoTexto(producto.tallas) : '';
    $('fDescripcion').value = producto ? comoTexto(producto.descripcion) : '';

    $('fPreview').src = producto ? origen(producto) : sinImagen;
    $('fNombreArchivo').textContent = 'Ningún archivo elegido';
    $('btnQuitarFoto').hidden = !producto?.imagen;
    $('btnQuitarFoto').disabled = false;

    modal.hidden = false;
    $('fCodigo').focus();
}

function cerrarModal() {
    modal.hidden = true;
}

$('btnAgregar').addEventListener('click', () => abrirModal());
$('modalCerrar').addEventListener('click', cerrarModal);
$('modalCancelar').addEventListener('click', cerrarModal);
modal.addEventListener('click', (e) => { if (e.target === modal) cerrarModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) cerrarModal(); });

$('fImagen').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    if (archivo.size > 3 * 1024 * 1024) {
        e.target.value = '';
        $('fNombreArchivo').textContent = 'La imagen supera los 3 MB.';
        return aviso('La imagen supera los 3 MB.', true);
    }
    $('fNombreArchivo').textContent = archivo.name;
    $('fPreview').src = URL.createObjectURL(archivo);
    $('btnQuitarFoto').hidden = true;
});

$('btnQuitarFoto').addEventListener('click', async () => {
    const producto = productos.find((p) => String(p.id) === $('fId').value);
    if (!producto || !confirm(`¿Quitar la foto de ${producto.nombre}?`)) return;

    const datos = new FormData();
    datos.append('accion', 'quitar');
    datos.append('id', producto.id);

    const boton = $('btnQuitarFoto');
    boton.disabled = true;
    try {
        await llamar({ method: 'POST', body: datos });
        aviso('Imagen eliminada');
        $('fPreview').src = sinImagen;
        $('fImagen').value = '';
        $('fNombreArchivo').textContent = 'Ningún archivo elegido';
        boton.hidden = true;
        await cargar();
        notificarCambio({ tipo: 'productos' });
    } catch (error) {
        aviso(error.message, true);
    } finally {
        boton.disabled = false;
    }
});

$('formProd').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formulario = e.target;

    if (!formulario.checkValidity()) {
        formulario.reportValidity();
        return;
    }

    const esEdicion = $('fAccion').value === 'editar';
    const datos = new FormData(formulario);
    const boton = $('btnGuardar');
    boton.disabled = true;
    boton.textContent = 'Guardando…';

    try {
        await llamar({ method: 'POST', body: datos });
        aviso(esEdicion ? 'Zapatilla actualizada' : 'Zapatilla agregada al catálogo');
        cerrarModal();
        await cargar();
        notificarCambio({ tipo: 'productos' });
    } catch (error) {
        aviso(error.message, true);
    } finally {
        boton.disabled = false;
        boton.textContent = 'Guardar';
    }
});

// Menú lateral en móvil 
const alternar = (abierto) => {
    $('sidebar').classList.toggle('abierto', abierto);
    $('velo').classList.toggle('visible', abierto);
};
$('btnMenu').addEventListener('click', () => alternar(true));
$('velo').addEventListener('click', () => alternar(false));

// Filtro de archivados y actualización 
const verArchivados = $('verArchivados');
if (verArchivados) {
    try {
        verArchivados.checked = localStorage.getItem('zapatillas-ver-archivados') === '1';
    } catch {
        /* Sin localStorage se usa el valor por defecto. */
    }
    verArchivados.addEventListener('change', () => {
        try {
            localStorage.setItem('zapatillas-ver-archivados', verArchivados.checked ? '1' : '0');
        } catch {
            /* Ignora el bloqueo de localStorage. */
        }
        cargar();
    });
}

$('btnActualizar')?.addEventListener('click', async () => {
    const boton = $('btnActualizar');
    const icono = boton.querySelector('i');
    boton.disabled = true;
    icono?.classList.add('girando');
    await cargar();
    icono?.classList.remove('girando');
    boton.disabled = false;
    if ($('alertaError').hidden) aviso('Datos actualizados');
});

// Refresca si otra pestaña cambió productos o ventas, o al volver a la pestaña.
const recargarSiHaceFalta = () => {
    if (!modal.hidden || Date.now() - ultimaCarga < 1500) return;
    cargar();
};
escucharCambios(recargarSiHaceFalta);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recargarSiHaceFalta();
});

cargar();
