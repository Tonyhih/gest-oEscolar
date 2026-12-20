import { describe, expect, it } from 'vitest';
import { bytesDataUrl, medidasReduzidas, PERIODOS_QUADRO, textoPeriodo, textoVazioQuadro } from '@/util/quadroHonra.js';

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

describe('quadro de honra especial – fotografias', () => {
  it('reduz o lado maior a 360 px, mantém a proporção e nunca aumenta', () => {
    expect(medidasReduzidas(1080, 1440)).toEqual({ largura: 270, altura: 360 });
    expect(medidasReduzidas(4000, 3000)).toEqual({ largura: 360, altura: 270 });
    expect(medidasReduzidas(200, 100)).toEqual({ largura: 200, altura: 100 });
  });

  it('conta os bytes de uma imagem em base64', () => {
    expect(bytesDataUrl(`data:image/jpeg;base64,${btoa('abcd')}`)).toBe(4);
    expect(bytesDataUrl(`data:image/jpeg;base64,${btoa('abcde')}`)).toBe(5);
  });
});
