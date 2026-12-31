import { onBeforeUnmount, onMounted } from 'vue';

// As células da tabela crescem quando o cursor se aproxima e as outras encolhem um pouco (RF128). Só muda --escala em cada
// célula (o CSS usa-a em transform): a tabela não muda de tamanho nem salta. Com o dedo não há cursor: quem cresce é a
// aula em que se toca (classes no componente).
const MAIOR = 1.16, MENOR = 0.95;

/** A escala de uma célula, conforme a distância do cursor (0: está em cima dela). */
export function escalaDe(distancia, alcance) {
  const perto = Math.max(0, 1 - distancia / alcance);
  return Number((MENOR + (MAIOR - MENOR) * perto ** 2).toFixed(3));
}

/** A distância de um ponto a um rectângulo (0 lá dentro). */
export function distanciaA({ left, right, top, bottom }, x, y) {
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

/**
 * @param {import('vue').Ref<HTMLElement|null>} raiz  o elemento com as células (td[data-lupa])
 * @param {() => boolean} [parada]  enquanto for verdade (a arrastar), as células ficam no tamanho normal
 */
export function useLupa(raiz, parada = () => false) {
  let pedido = 0, perto = null, cabeca = null;

  function limpar() {
    cancelAnimationFrame(pedido);
    pedido = 0;
    // Todas: uma aula que saiu do lugar deixa a célula vazia, já sem data-lupa
    raiz.value?.querySelectorAll('td').forEach((c) => c.style.removeProperty('--escala'));
    perto?.classList.remove('perto');
    cabeca?.classList.remove('perto');
    perto = null;
    cabeca = null;
  }

  function medir(x, y) {
    pedido = 0;
    if (!raiz.value || parada()) { limpar(); return; }
    let mais = null;
    // Primeiro mede-se tudo e só depois se escreve, para o browser não refazer as contas a cada célula
    const celulas = [...raiz.value.querySelectorAll('[data-lupa]')].map((c) => {
      const r = c.getBoundingClientRect();
      const d = distanciaA(r, x, y);
      if (d === 0) mais = c;
      return [c, escalaDe(d, Math.max(r.width, 90) * 1.4)];
    });
    for (const [c, escala] of celulas) c.style.setProperty('--escala', escala);
    if (mais === perto) return;
    perto?.classList.remove('perto');
    cabeca?.classList.remove('perto');
    perto = mais;
    cabeca = mais?.closest('tbody')?.previousElementSibling?.querySelector('tr:last-child')?.cells[mais.cellIndex] ?? null;
    perto?.classList.add('perto');
    cabeca?.classList.add('perto');
  }

  function mexer(e) {
    if (e.pointerType === 'touch') return;
    if (parada()) { if (perto) limpar(); return; }
    cancelAnimationFrame(pedido);
    pedido = requestAnimationFrame(() => medir(e.clientX, e.clientY));
  }

  let ouvinte = null;
  onMounted(() => {
    // Quem pede menos movimento no aparelho fica com a tabela quieta
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    ouvinte = raiz.value;
    ouvinte?.addEventListener('pointermove', mexer);
    ouvinte?.addEventListener('pointerleave', limpar);
  });
  onBeforeUnmount(() => {
    ouvinte?.removeEventListener('pointermove', mexer);
    ouvinte?.removeEventListener('pointerleave', limpar);
    cancelAnimationFrame(pedido);
  });
}
