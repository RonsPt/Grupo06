// tema.js · cargar ANTES de prediccion.js (ambos type="module")
const raiz = document.documentElement;
const CLAVE = 'solestats-tema';

function colorCss(nombre) {
    return getComputedStyle(raiz).getPropertyValue(nombre).trim();
}

function aplicarTema(tema) {
    raiz.dataset.theme = tema;
    raiz.dataset.bsTheme = tema;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', tema);
    try { localStorage.setItem(CLAVE, tema); } catch (e) { /* modo privado */ }

    // Chart.js: colores globales + redibujar los gráficos ya creados
    if (window.Chart) {
        Chart.defaults.color = colorCss('--suave');
        Chart.defaults.borderColor = colorCss('--grilla');
        Object.values(Chart.instances).forEach(g => g.update());
    }
    document.dispatchEvent(new CustomEvent('temacambio', { detail: { tema } }));
}

aplicarTema(raiz.dataset.theme === 'light' ? 'light' : 'dark');

document.getElementById('btnTema')?.addEventListener('click', () => {
    aplicarTema(raiz.dataset.theme === 'light' ? 'dark' : 'light');
});

// Carrusel del top 5
const pista = document.getElementById('topProductos');
const prev = document.querySelector('[data-car="prev"]');
const next = document.querySelector('[data-car="next"]');

if (pista && prev && next) {
    const paso = () => Math.max(pista.clientWidth * 0.8, 240);
    const actualizar = () => {
        prev.disabled = pista.scrollLeft <= 8;
        next.disabled = pista.scrollLeft + pista.clientWidth >= pista.scrollWidth - 8;
    };
    prev.addEventListener('click', () => pista.scrollBy({ left: -paso() }));
    next.addEventListener('click', () => pista.scrollBy({ left: paso() }));
    pista.addEventListener('scroll', actualizar, { passive: true });
    new ResizeObserver(actualizar).observe(pista);
    new MutationObserver(actualizar).observe(pista, { childList: true });
    actualizar();
}
