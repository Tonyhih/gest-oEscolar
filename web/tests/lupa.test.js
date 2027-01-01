import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';
import { desvios, repartir, useLupa } from '@/composables/useLupa.js';

const soma = (l) => l.reduce((a, b) => a + b, 0);

describe('a célula que cresce com o cursor (RF128)', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('o que uma faixa ganha, as outras perdem: a soma é a mesma e nenhuma encolhe de mais', () => {
    const r = repartir([100, 100, 100, 100, 100], 1, 140);
    expect(r).toEqual([90, 140, 90, 90, 90]);
    expect(desvios([100, 100, 100, 100, 100], r)).toEqual([[0, -10], [-10, 30], [30, 20], [20, 10], [10, 0]]);
    const pedeDemais = repartir([60, 28, 28], 0, 900);
    expect(soma(pedeDemais)).toBeCloseTo(116);
    expect(pedeDemais[1]).toBeCloseTo(28 * 0.74);
    expect(repartir([50], 0, 90)).toEqual([50]);
    expect(repartir([50, 60], 1, 10)).toEqual([50, 60]);
  });

  const abrir = (parada) => {
    vi.stubGlobal('requestAnimationFrame', (fn) => { fn(); return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const linha = '<tr><th>t</th><td data-lupa><div class="celula"></div></td><td data-lupa><div class="celula"></div></td><td></td></tr>';
    const w = mount({ setup() { const raiz = ref(null); const { crescer } = useLupa(raiz, parada); return { raiz, crescer }; },
      template: `<div ref="raiz"><table><thead><tr><th></th><th>Seg</th><th>Ter</th><th>Qua</th></tr></thead><tbody>${linha}${linha}${linha}</tbody></table></div>` }, { attachTo: document.body });
    // Uma tabela de 3 × 3, com células de 100 × 50 e 4 entre elas
    w.findAll('tr').forEach((tr, l) => { tr.element.getBoundingClientRect = () => ({ height: 50 }); [...tr.element.cells].forEach((c, n) => {
      c.getBoundingClientRect = () => ({ left: n * 104, right: n * 104 + 100, top: l * 54, bottom: l * 54 + 50, width: 100, height: 50 }); }); });
    const mexer = (x, y, tipo = 'mouse') => { const e = new MouseEvent('pointermove', { clientX: x, clientY: y }); e.pointerType = tipo; w.element.dispatchEvent(e); };
    const td = (l, n) => w.findAll('tbody tr')[l].findAll('td')[n].element;
    /** A caixa de dentro de uma célula, como o CSS a desenha. */
    const caixa = (l, n) => { const c = td(l, n), r = c.getBoundingClientRect(), v = (k) => parseFloat(c.style.getPropertyValue(k)) || 0;
      return { left: r.left + v('--esquerda'), right: r.right - v('--direita'), top: r.top + v('--cima'), bottom: r.bottom - v('--baixo') }; };
    return { w, mexer, td, caixa };
  };

  it('a célula cresce, a tabela fica do mesmo tamanho e nenhuma tapa outra, nas pontas também', () => {
    const { w, mexer, caixa } = abrir();
    for (const [l, n] of [[0, 0], [0, 1], [1, 1], [2, 0]]) {
      mexer((n + 1) * 104 + 50, (l + 1) * 54 + 25);
      const c = caixa(l, n);
      expect([c.right - c.left, c.bottom - c.top]).toEqual([expect.closeTo(122), expect.closeTo(57.5)]);
      const todas = [0, 1, 2].flatMap((a) => [0, 1, 2].map((b) => caixa(a, b)));
      expect([Math.min(...todas.map((x) => x.left)), Math.max(...todas.map((x) => x.right)), Math.min(...todas.map((x) => x.top)), Math.max(...todas.map((x) => x.bottom))])
        .toEqual([104, 412, 54, 212].map((x) => expect.closeTo(x)));
      const tapadas = todas.flatMap((x, i) => todas.slice(i + 1).filter((y) => x.left < y.right - 0.1 && y.left < x.right - 0.1 && x.top < y.bottom - 0.1 && y.top < x.bottom - 0.1));
      expect(tapadas).toEqual([]);
      expect(w.findAll('td.perto')).toHaveLength(1);
    }
    w.unmount();
  });

  it('só com o cursor: o dedo não mexe nas células; ao sair, ou num lugar sem aula, tudo volta ao tamanho normal', () => {
    vi.useFakeTimers();
    const { w, mexer, td } = abrir();
    const estado = () => [td(0, 0).style.getPropertyValue('--direita'), td(0, 0).classList.contains('perto'), w.findAll('th.perto').map((t) => t.text())];
    mexer(150, 70, 'touch');
    expect(estado()).toEqual(['', false, []]);
    mexer(150, 70);
    expect(estado()).toEqual(['-22px', true, ['Seg']]);
    mexer(3 * 104 + 50, 70);
    expect(estado()).toEqual(['', false, []]);
    mexer(150, 70);
    w.element.dispatchEvent(new MouseEvent('pointerleave'));
    expect(estado()).toEqual(['', false, []]);
    expect(w.find('table').classes()).toEqual(['com-lupa']); // as alturas só se largam depois da animação
    vi.advanceTimersByTime(200);
    expect([w.find('table').classes(), w.find('tbody tr').element.style.height]).toEqual([[], '']);
    w.unmount();
  });

  it('sem cursor, a aula em que se toca fica grande até se largar; a arrastar, nenhuma cresce', () => {
    const arrasta = ref(false);
    const { w, mexer, td } = abrir(() => arrasta.value);
    w.vm.crescer(td(1, 0));
    expect(td(1, 0).classList.contains('perto')).toBe(true);
    mexer(250, 70);
    expect([td(1, 0), td(0, 1)].map((c) => c.classList.contains('perto'))).toEqual([false, true]);
    w.element.dispatchEvent(new MouseEvent('pointerleave'));
    expect(td(1, 0).classList.contains('perto')).toBe(true);
    arrasta.value = true;
    mexer(250, 70);
    expect(w.findAll('td.perto')).toHaveLength(0);
    arrasta.value = false;
    w.vm.crescer(td(1, 0));
    w.vm.crescer(null);
    expect(w.findAll('td.perto')).toHaveLength(0);
    w.unmount();
  });
});
