/* Menú desplegable del avatar: perfil, configuración y cerrar sesión. */
const usuario = document.querySelector('[data-menu-usuario]');

if (usuario) {
    const boton = usuario.querySelector('[data-menu-usuario-boton]');
    const panel = usuario.querySelector('[data-menu-usuario-panel]');
    const items = [...panel.querySelectorAll('[role="menuitem"]')];
    let temporizador;

    const avisar = (texto, error = false) => {
        const el = document.getElementById('aviso');
        if (!el) return;
        el.textContent = texto;
        el.className = `aviso visible${error ? ' aviso--error' : ''}`;
        clearTimeout(temporizador);
        temporizador = setTimeout(() => el.classList.remove('visible'), 3200);
    };

    const abrir = (visible, enfocar = false) => {
        panel.hidden = !visible;
        boton.setAttribute('aria-expanded', String(visible));
        if (visible && enfocar) items[0]?.focus();
    };

    const cerrar = (devolverFoco = false) => {
        if (panel.hidden) return;
        abrir(false);
        if (devolverFoco) boton.focus();
    };

    boton.addEventListener('click', (e) => {
        e.stopPropagation();
        abrir(panel.hidden);
    });

    document.addEventListener('click', (e) => {
        if (!usuario.contains(e.target)) cerrar();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') cerrar(true);
    });

    boton.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            abrir(true, true);
        }
    });

    panel.addEventListener('keydown', (e) => {
        const indice = items.indexOf(document.activeElement);

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            items[indice < 0 ? 0 : (indice + 1) % items.length]?.focus();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            items[indice < 0 ? items.length - 1 : (indice - 1 + items.length) % items.length]?.focus();
        } else if (e.key === 'Home') {
            e.preventDefault();
            items[0]?.focus();
        } else if (e.key === 'End') {
            e.preventDefault();
            items.at(-1)?.focus();
        } else if (e.key === 'Tab') {
            cerrar();
        }
    });

    panel.addEventListener('click', (e) => {
        const item = e.target.closest('[data-accion-usuario]');
        if (!item) return;

        const accion = item.dataset.accionUsuario;
        cerrar(true);

        if (accion === 'salir') {
            if (confirm('¿Quieres cerrar la sesión?')) {
                avisar('Sesión cerrada. (Demo: aún no hay autenticación real).');
            }
            return;
        }

        const mensajes = {
            perfil: 'Mi perfil estará disponible próximamente.',
            configuracion: 'Configuración estará disponible próximamente.',
        };
        avisar(mensajes[accion] ?? 'Acción no disponible.');

        // Para conectar acciones reales:
        // perfil:        window.location.href = 'perfil.html';
        // configuracion: window.location.href = 'configuracion.html';
        // salir:         await fetch('../api/logout.php'); window.location.href = 'login.html';
    });

    // Cierra el menú al abrir el sidebar en móvil.
    document.getElementById('btnMenu')?.addEventListener('click', () => cerrar());
}
