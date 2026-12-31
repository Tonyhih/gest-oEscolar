import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';
import { distanciaA, escalaDe, useLupa } from '@/composables/useLupa.js';

describe('células que crescem com o cursor (RF128)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a que está debaixo do cursor fica maior, as vizinhas menos e as de longe encolhem', () => {
    expect(escalaDe(0, 100)).toBe(1.16);
    expect(escalaDe(30, 100)).toBeGreaterThan(1);
    expect(escalaDe(30, 100)).toBeLessThan(escalaDe(10, 100));
    expect(escalaDe(100, 100)).toBe(0.95);
    expect(escalaDe(900, 100)).toBe(0.95);
    const r = { left: 10, right: 20, top: 10, bottom: 20 };
    expect([distanciaA(r, 15, 15), distanciaA(r, 23, 24)]).toEqual([0, 5]);
  });

  it('só com o cursor: o dedo não mexe nas células, e ao sair tudo volta ao tamanho normal', async () => {
    vi.stubGlobal('requestAnimationFrame', (fn) => { fn(); return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const w = mount({ setup() { const raiz = ref(null); useLupa(raiz); return { raiz }; },
      template: '<div ref="raiz"><table><thead><tr><th>Seg</th><th>Ter</th></tr></thead><tbody><tr><td data-lupa></td><td data-lupa></td></tr></tbody></table></div>' });
    const [a, b] = w.findAll('td').map((t) => t.element);
    a.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 50, width: 100 });
    b.getBoundingClientRect = () => ({ left: 500, right: 600, top: 0, bottom: 50, width: 100 });
    const mexer = (tipo) => { const e = new MouseEvent('pointermove', { clientX: 50, clientY: 25 }); e.pointerType = tipo; w.element.dispatchEvent(e); };
    mexer('touch');
    expect(a.style.getPropertyValue('--escala')).toBe('');
    mexer('mouse');
    expect([a, b].map((c) => c.style.getPropertyValue('--escala'))).toEqual(['1.16', '0.95']);
    expect([a.classList.contains('perto'), w.find('th').classes()]).toEqual([true, ['perto']]);
    w.element.dispatchEvent(new MouseEvent('pointerleave'));
    expect([a.style.getPropertyValue('--escala'), a.classList.contains('perto')]).toEqual(['', false]);
    w.unmount();
  });
});
