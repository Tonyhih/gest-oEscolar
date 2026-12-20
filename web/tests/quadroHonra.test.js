import { describe, expect, it } from 'vitest';
import { PERIODOS_QUADRO, textoPeriodo, textoVazioQuadro } from '@/util/quadroHonra.js';

describe('quadro de honra', () => {
  it('três trimestres e o ano, com os valores da API', () => {
    expect(PERIODOS_QUADRO.map((p) => p.valor)).toEqual(['1', '2', '3', 'ano']);
  });

  it('nomeia o período', () => {
    expect(textoPeriodo('2')).toBe('2.º trimestre');
    expect(textoPeriodo(3)).toBe('3.º trimestre');
    expect(textoPeriodo('ano')).toBe('ano lectivo');
    expect(textoPeriodo(null)).toBe('trimestre');
  });

  it('o texto vazio do portal lembra as notas publicadas', () => {
    expect(textoVazioQuadro('1')).toBe('Ainda não há alunos com média de 15 ou mais no 1.º trimestre.');
    expect(textoVazioQuadro('ano', { portal: true })).toContain('publicadas');
  });
});
