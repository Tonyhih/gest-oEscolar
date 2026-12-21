import { describe, it, expect } from 'vitest';
import { decidirTransicao, notaNecessaria } from '../../src/dominio/avaliacao/index.js';

const normal20 = { notaMinimaAprovacao: 10, minimoNegativa: 7, maxNegativas: 2, classeDeExame: false };
const normal10 = { notaMinimaAprovacao: 5, minimoNegativa: 3.5, maxNegativas: 2, classeDeExame: false };
const exame20 = { ...normal20, classeDeExame: true };
const r = (notaFinal, chave = false) => ({ notaFinal, chave });

describe('decidirTransicao – classes normais', () => {
  it('RN13: duas negativas (9 e 8) fora das disciplinas-chave → transita', () => {
    expect(decidirTransicao(normal20, [r(12), r(9), r(8), r(14, true)]).situacao).toBe('transita');
  });
  it('RN13: uma negativa de 7 → não transita', () => {
    expect(decidirTransicao(normal20, [r(12), r(7)]).situacao).toBe('nao_transita');
  });
  it('RN13: três negativas → não transita', () => {
    expect(decidirTransicao(normal20, [r(9), r(9), r(9), r(12)]).situacao).toBe('nao_transita');
  });
  it('RN14: escala 0–10, negativas de 4 → transita; de 3 → não transita', () => {
    expect(decidirTransicao(normal10, [r(4), r(4), r(6)]).situacao).toBe('transita');
    expect(decidirTransicao(normal10, [r(3), r(6)]).situacao).toBe('nao_transita');
  });
  it('RN15: negativa numa disciplina-chave → não transita', () => {
    const d = decidirTransicao(normal20, [r(9, true), r(12)]);
    expect(d.situacao).toBe('nao_transita');
    expect(d.motivos).toContain('Negativa numa disciplina-chave.');
  });
  it('nota final em falta → pendente', () => {
    expect(decidirTransicao(normal20, [r(12), r(null)]).situacao).toBe('pendente');
  });
});

describe('decidirTransicao – classes de exame', () => {
  it('RN17: todas positivas → transita', () => {
    expect(decidirTransicao(exame20, [r(10), r(11), r(15, true)]).situacao).toBe('transita');
  });
  it('RN17: uma única negativa de 9, não-chave → não transita', () => {
    expect(decidirTransicao(exame20, [r(9), r(12), r(12)]).situacao).toBe('nao_transita');
  });
});

describe('notaNecessaria – «Quanto preciso?»', () => {
  const normal = { classeDeExame: false, notaMinima: 10, escalaMaxima: 20 };
  const exame = { classeDeExame: true, notaMinima: 10, escalaMaxima: 20 };
  it('classe normal, 2 trimestres publicados: MT3 mínima para MF ≥ 9,5', () => {
    // (9 + 8 + x) / 3 ≥ 9,5 → x ≥ 11,5
    expect(notaNecessaria({ ...normal, mts: [9, 8, null] })).toEqual({ precisa: 11.5, quando: 'trimestres', faltam: 1, estado: 'esforco' });
  });
  it('classe normal, 1 trimestre publicado: média nos 2 que faltam', () => {
    // (14 + 2x) / 3 ≥ 9,5 → x ≥ 7,25 → 7,3
    expect(notaNecessaria({ ...normal, mts: [14, null, null] })).toMatchObject({ precisa: 7.3, faltam: 2, estado: 'folga' });
  });
  it('já garantida e impossível', () => {
    expect(notaNecessaria({ ...normal, mts: [18, 17, null] })).toMatchObject({ precisa: 0, estado: 'garantida' });
    expect(notaNecessaria({ ...normal, mts: [2, 3, null] })).toMatchObject({ precisa: 23.5, estado: 'impossivel' });
  });
  it('escala de 10 valores (mínimo 5)', () => {
    // (4 + 4 + x) / 3 ≥ 4,5 → x ≥ 5,5
    expect(notaNecessaria({ classeDeExame: false, notaMinima: 5, escalaMaxima: 10, mts: [4, 4, null] })).toMatchObject({ precisa: 5.5 });
  });
  it('classe de exame com o 3.º trimestre publicado: nota mínima no exame', () => {
    // CAP = 9; 0,4 × 9 + 0,6 × PF ≥ 9,5 → PF ≥ 9,833… → 9,9
    expect(notaNecessaria({ ...exame, mts: [9, 9, 9] })).toEqual({ precisa: 9.9, quando: 'exame', faltam: 0, estado: 'folga' });
  });
  it('classe de exame antes do 3.º trimestre: a mesma nota no 3.º e no exame', () => {
    // 0,4 × (16 + x) / 3 + 0,6 x ≥ 9,5 → x (0,1333 + 0,6) ≥ 9,5 − 2,1333 → x ≥ 10,045… → 10,1
    expect(notaNecessaria({ ...exame, mts: [8, 8, null] })).toMatchObject({ precisa: 10.1, quando: 'trimestres_e_exame', faltam: 1 });
  });
  it('nada a calcular: sem trimestres, ano fechado ou exame lançado', () => {
    expect(notaNecessaria({ ...normal, mts: [null, null, null] })).toBeNull();
    expect(notaNecessaria({ ...normal, mts: [10, 10, 10] })).toBeNull();
    expect(notaNecessaria({ ...exame, mts: [10, 10, 10], exame: 12 })).toBeNull();
    expect(notaNecessaria({ ...normal, mts: [null, 10, null] })).toBeNull();
  });
});
