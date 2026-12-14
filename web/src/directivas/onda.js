// Efeito de onda ao carregar num botão ou ligação do menu: um círculo que nasce no ponto do clique
// e se desvanece. Não faz nada para quem pediu ao sistema para reduzir as animações.
const reduzir = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function criarOnda(el, ev) {
  if (reduzir()) return;
  const r = el.getBoundingClientRect();
  const d = Math.max(r.width, r.height) * 2;
  // Teclado (sem coordenadas): a onda nasce no centro
  const x = (ev.clientX || r.left + r.width / 2) - r.left - d / 2;
  const y = (ev.clientY || r.top + r.height / 2) - r.top - d / 2;
  const onda = document.createElement('span');
  onda.className = 'onda';
  onda.setAttribute('aria-hidden', 'true');
  Object.assign(onda.style, { width: `${d}px`, height: `${d}px`, left: `${x}px`, top: `${y}px` });
  el.appendChild(onda);
  onda.addEventListener('animationend', () => onda.remove(), { once: true });
}

export const vOnda = {
  mounted(el) {
    el.classList.add('onda-alvo');
    el._onda = (ev) => criarOnda(el, ev);
    el._ondaTecla = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') criarOnda(el, ev); };
    el.addEventListener('pointerdown', el._onda);
    el.addEventListener('keydown', el._ondaTecla);
  },
  unmounted(el) {
    el.removeEventListener('pointerdown', el._onda);
    el.removeEventListener('keydown', el._ondaTecla);
  },
};
