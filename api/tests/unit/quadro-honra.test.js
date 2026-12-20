import { describe, it, expect } from 'vitest';
import { limiarDaEscala, ordenarQuadro } from '../../src/services/quadroHonra.js';

const l = (nome, media, escala = 20) => ({ nome, media, escala });

describe('Quadro de honra – limiar e ordem', () => {
  it('o limiar é 15 em 20 e 7,5 em 10', () => {
    expect(limiarDaEscala(20)).toBe(15);
    expect(limiarDaEscala(10)).toBe(7.5);
  });

  it('só entram as médias iguais ou superiores ao limiar (com duas casas)', () => {
    const r = ordenarQuadro([l('Ana', 15), l('Bento', 14.99), l('Carla', 14.996), l('Dário', '16.5')]);
    expect(r.map((x) => [x.nome, x.media])).toEqual([['Dário', 16.5], ['Ana', 15], ['Carla', 15]]);
  });

  it('da maior para a menor; empates na mesma posição (1, 1, 3) e por ordem do nome', () => {
    const r = ordenarQuadro([l('Zé', 17), l('Ana', 18), l('Bia', 17), l('Rui', 15.5)]);
    expect(r.map((x) => [x.posicao, x.nome])).toEqual([[1, 'Ana'], [2, 'Bia'], [2, 'Zé'], [4, 'Rui']]);
  });

  it('na escala 0 a 10 conta a proporção: 8 em 10 fica entre 17 e 15 em 20', () => {
    const r = ordenarQuadro([l('Ana', 15), l('Bia', 8, 10), l('Caio', 17), l('Dina', 7, 10)]);
    expect(r.map((x) => x.nome)).toEqual(['Caio', 'Bia', 'Ana']);
  });
});
