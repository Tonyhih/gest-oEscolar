// Alternativa ao «gap» em flex: o texto solto ao lado de um elemento (util/gapFlex.js).
import { describe, it, expect } from 'vitest';
import { tratarTextoSolto, temGapFlex, marcarFaltaDeGapFlex } from '@/util/gapFlex.js';

const flex = (gap = '0.5rem', direccao = 'row') => () => ({ display: 'flex', flexDirection: direccao, getPropertyValue: (p) => (p === '--gap-flex-coluna' || p === '--gap-flex-linha' ? gap : '') });
const montar = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };

describe('texto solto sem gap em flex', () => {
  it('ícone seguido de texto: o ícone leva a margem à direita', () => {
    const d = montar('<svg></svg> Início');
    tratarTextoSolto(d, flex());
    expect(d.firstElementChild.style.marginRight).toBe('0.5rem');
  });

  it('texto seguido de ícone: o ícone leva a margem à esquerda', () => {
    const d = montar('Seguinte <svg></svg>');
    tratarTextoSolto(d, flex());
    expect(d.firstElementChild.style.marginLeft).toBe('0.5rem');
  });

  it('ícone, texto e etiqueta: só o ícone (a etiqueta já tem a margem do CSS)', () => {
    const d = montar('<svg></svg> Notas <span>3</span>');
    tratarTextoSolto(d, flex());
    expect(d.children[0].style.marginRight).toBe('0.5rem');
    expect(d.children[1].style.marginLeft).toBe('');
  });

  it('em coluna, a margem vai para baixo; sem gap ou sem flex, nada muda', () => {
    const d = montar('<svg></svg> Texto');
    tratarTextoSolto(d, flex('1rem', 'column'));
    expect(d.firstElementChild.style.marginBottom).toBe('1rem');
    const e = montar('<svg></svg> Texto');
    tratarTextoSolto(e, flex('0px'));
    tratarTextoSolto(e, () => ({ display: 'block', flexDirection: 'row', getPropertyValue: () => '1rem' }));
    expect(e.firstElementChild.getAttribute('style')).toBeNull();
  });

  it('quando o texto desaparece, a margem dada sai e a do próprio elemento volta', () => {
    const d = montar('<svg style="margin-right: 2px"></svg> Texto');
    tratarTextoSolto(d, flex());
    expect(d.firstElementChild.style.marginRight).toBe('0.5rem');
    d.lastChild.remove();
    tratarTextoSolto(d, flex());
    expect(d.firstElementChild.style.marginRight).toBe('2px');
  });

  it('marcarFaltaDeGapFlex só marca o <html> quando o browser não aplica o gap', () => {
    // No jsdom não há layout: o teste do gap dá «não tem», como num browser antigo
    expect(temGapFlex()).toBe(false);
    expect(marcarFaltaDeGapFlex()).toBe(true);
    expect(document.documentElement.classList.contains('sem-gap-flex')).toBe(true);
  });
});
