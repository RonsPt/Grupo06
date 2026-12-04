/*
 * Avisa a las demás pestañas que los datos cambiaron.
 * Usa BroadcastChannel y, como respaldo, el evento "storage" de localStorage.
 */
const CANAL = 'zapatillas-datos';
const CLAVE = 'zapatillas-datos-version';

let canal = null;
try {
    canal = new BroadcastChannel(CANAL);
} catch {
    canal = null;
}

export function notificarCambio(detalle = {}) {
    const mensaje = { ts: Date.now(), ...detalle };

    try {
        canal?.postMessage(mensaje);
    } catch {
        /* Sin BroadcastChannel: el respaldo es localStorage. */
    }

    try {
        localStorage.setItem(CLAVE, JSON.stringify(mensaje));
    } catch {
        /* Si localStorage está bloqueado, no hay sincronización entre pestañas.(MEJORARR) */
    }
}

export function escucharCambios(callback) {
    const manejar = (datos) => {
        if (datos && typeof datos === 'object') callback(datos);
    };

    if (canal) {
        canal.addEventListener('message', (evento) => manejar(evento.data));
    }

    window.addEventListener('storage', (evento) => {
        if (evento.key !== CLAVE || !evento.newValue) return;
        try {
            manejar(JSON.parse(evento.newValue));
        } catch {
            /* Ignora mensajes con formato inválido. */
        }
    });
}
