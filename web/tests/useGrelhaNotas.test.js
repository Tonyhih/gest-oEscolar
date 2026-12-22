import { describe, it, expect } from 'vitest';
import { ref } from 'vue';
import { useGrelhaNotas, textoDaNota } from '@/composables/useGrelhaNotas.js';

// F5.5: as regras da grelha de notas que a pauta da turma (NotasView) e o lançamento (LancarNotasView) partilham.
const linha = (mais = {}) => ({ ac: [null, null, null, null, null], mac: null, mt: null, ed: { ac: ['', '', '', '', ''], npp: '', npt: '' }, ...mais });

function grelha({ avaliacao = { escalaMaxima: 20, notaMinimaAprovacao: 10, pesosAc: [20, 20, 20, 20, 20] }, linhas = [], edita = true, soMac = false, aberto } = {}) {
  const podeEditar = ref(edita);
  const r = useGrelhaNotas({
    avaliacao: ref(avaliacao),
    linhas: ref(linhas),
    estadoTrimestre: ref(aberto === undefined ? undefined : { aberto }),
    podeEditar: () => podeEditar.value,
    soMac: ref(soMac),
    campos: { acs: (l) => l.ed.ac, npp: (l) => l.ed.npp, npt: (l) => l.ed.npt },
  });
  return { ...r, podeEditar };
}

describe('useGrelhaNotas (F5.5)', () => {
  it('textoDaNota: vazio sem nota e vírgula decimal', () => {
    expect(textoDaNota(null)).toBe('');
    expect(textoDaNota(undefined)).toBe('');
    expect(textoDaNota(12.5)).toBe('12,5');
    expect(textoDaNota(0)).toBe('0');
  });

  it('escala, nota mínima e pesos vêm da classe, com os valores por omissão sem configuração', () => {
    const g = grelha({ avaliacao: { escalaMaxima: 10, notaMinimaAprovacao: 5, pesosAc: [10, 20, 30, 20, 20] } });
    expect([g.escala.value, g.minima.value, g.pesos.value]).toEqual([10, 5, [10, 20, 30, 20, 20]]);
    const sem = grelha({ avaliacao: undefined });
    expect([sem.escala.value, sem.minima.value]).toEqual([20, 10]);
    expect(sem.pesos.value.length).toBe(5);
  });

  it('erroCelula: vazio aceite, texto recusado, fora da escala recusado', () => {
    const g = grelha();
    expect(g.erroCelula('')).toBe('');
    expect(g.erroCelula('12,5')).toBe('');
    expect(g.erroCelula('abc')).toBe('Não é um número');
    expect(g.erroCelula('21')).toBe('Entre 0 e 20');
    expect(g.erroCelula('-1')).toBe('Entre 0 e 20');
  });

  it('negativa: só abaixo da nota mínima, nunca sem nota', () => {
    const g = grelha();
    expect(g.negativa(9.9)).toBe(true);
    expect(g.negativa(10)).toBe(false);
    expect(g.negativa(null)).toBe(false);
    expect(g.negativa(undefined)).toBe(false);
  });

  it('publicada e aberto na turma: a grelha manda; sem alunos vale o trimestre do ano lectivo', () => {
    expect(grelha({ linhas: [linha({ publicada: true, aberto: false })], aberto: true }).publicada.value).toBe(true);
    expect(grelha({ linhas: [linha({ aberto: false })], aberto: true }).abertoNaTurma.value).toBe(false);
    const vazia = grelha({ aberto: true });
    expect([vazia.publicada.value, vazia.abertoNaTurma.value]).toEqual([false, true]);
    expect(grelha().abertoNaTurma.value).toBe(false);
  });

  it('MAC previsto: média ponderada das AC escritas; sem AC, uma nota antiga mantém o MAC', () => {
    const g = grelha();
    expect(g.macPrevisto(linha({ ed: { ac: ['10', '12', '14', '', ''], npp: '', npt: '' } }))).toBe(12);
    expect(g.macPrevisto(linha({ mac: 15 }))).toBe(15);
    expect(g.macAntigo(linha({ mac: 15 }))).toBe(true);
    // Tinha AC gravadas e o professor apagou-as: já não há MAC previsto
    expect(g.macPrevisto(linha({ mac: 15, ac: [15, null, null, null, null] }))).toBe(null);
    expect(g.macPrevisto(linha())).toBe(null);
  });

  it('MT prevista: média do MAC e das provas; sem provas é o MAC', () => {
    const l = linha({ ed: { ac: ['12', '12', '12', '12', '12'], npp: '9', npt: '15' } });
    expect(grelha().mtPrevista(l)).toBe(12);
    expect(grelha({ soMac: true }).mtPrevista(l)).toBe(12);
    expect(grelha().mtPrevista(linha({ ed: { ac: ['12', '', '', '', ''], npp: '10', npt: '' } }))).toBe(null);
  });

  it('sem poder editar, mostra o MAC e a MT gravados pelo servidor', () => {
    const g = grelha({ edita: false });
    const l = linha({ mac: 11, mt: 13, ed: { ac: ['20', '20', '20', '20', '20'], npp: '20', npt: '20' } });
    expect([g.macPrevisto(l), g.mtPrevista(l)]).toEqual([11, 13]);
    g.podeEditar.value = true;
    expect(g.macPrevisto(l)).toBe(20);
  });
});
