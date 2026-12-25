import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { AjusteVoto, ConselhoNotas, EstadoConselho } from '../../src/dominio/conselho/index.js';
import { Conflito, RegraViolada, SemPermissao } from '../../src/dominio/partilhado/erros.js';

// F1.3: o conselho de notas da turma no domínio.

const director = { perfil: 'director', turmasDirigidas: [] };
const professor = { perfil: 'professor', turmasDirigidas: ['t1'] };
const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('ConselhoNotas', () => {
  it('não há conselho com votos na Iniciação nem na 13.ª classe', () => {
    expect(erro(() => ConselhoNotas.exigirTurmaComVotos({ avaliacao_qualitativa: true }))).toBeInstanceOf(RegraViolada);
    expect(erro(() => ConselhoNotas.exigirTurmaComVotos({ apenas_estagio: true })).message)
      .toBe('A 13.ª classe é só de estágio e TFC: não há conselho de notas com votos.');
    expect(() => ConselhoNotas.exigirTurmaComVotos({})).not.toThrow();
  });

  it('gerem o conselho a direcção pedagógica e o director da turma; só a direcção reabre', () => {
    expect(ConselhoNotas.podeGerir(director, {})).toBe(true);
    expect(ConselhoNotas.podeGerir(professor, { ehDirectorTurma: true })).toBe(true);
    expect(ConselhoNotas.podeGerir(professor, { ehDirectorTurma: false })).toBe(false);
    expect(erro(() => ConselhoNotas.exigirGestao(false))).toBeInstanceOf(SemPermissao);
    expect(() => ConselhoNotas.exigirReabertura(director)).not.toThrow();
    expect(erro(() => ConselhoNotas.exigirReabertura(professor))).toBeInstanceOf(SemPermissao);
  });

  it('abre-se depois de publicado o 3.º trimestre, uma vez por turma', () => {
    expect(erro(() => ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: false }))).toBeInstanceOf(RegraViolada);
    expect(erro(() => ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: true, jaExiste: true }))).toBeInstanceOf(Conflito);
    expect(() => ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: true })).not.toThrow();
  });

  it('só os professores da turma constam como presentes', () => {
    expect(() => ConselhoNotas.exigirPresentes(['p1'], ['p1', 'p2'])).not.toThrow();
    expect(() => ConselhoNotas.exigirPresentes([], [])).not.toThrow();
    expect(erro(() => ConselhoNotas.exigirPresentes(['p9'], ['p1'])).message).toBe('Só os professores da turma podem constar como presentes.');
  });

  it('as alterações precisam do conselho aberto', () => {
    expect(erro(() => ConselhoNotas.abertoDe(undefined)).message).toBe('O conselho de notas desta turma ainda não foi aberto.');
    expect(erro(() => ConselhoNotas.abertoDe({ id: 'c1', estado: 'fechado' })).message)
      .toBe('A acta do conselho de notas está fechada. Só o director a pode reabrir.');
    expect(ConselhoNotas.abertoDe({ id: 'c1', estado: 'aberto' }).id).toBe('c1');
  });

  it('fechar e reabrir a acta', () => {
    const cn = ConselhoNotas.daLinha({ id: 'c1', estado: 'aberto' });
    expect(erro(() => cn.reabrir()).message).toBe('A acta do conselho de notas já está aberta.');
    expect(cn.fechar()).toEqual({ estado: 'fechado' });
    expect(erro(() => cn.fechar())).toBeInstanceOf(RegraViolada);
    expect(cn.reabrir()).toEqual({ estado: 'aberto' });
    expect(cn.paraLinha()).toEqual({ id: 'c1', estado: 'aberto' });
  });

  it('um voto precisa da nota final, que tem de ser negativa, e é o que falta para a mínima', () => {
    expect(() => ConselhoNotas.exigirVoto(1, { sigla: 'MAT', notaCalculada: 8, valores: 2, notaMinima: 10 })).not.toThrow();
    expect(() => ConselhoNotas.exigirVoto(1, { sigla: 'MAT', notaCalculada: 4, valores: 1, notaMinima: 5 })).not.toThrow();
    expect(erro(() => ConselhoNotas.exigirVoto(2, { sigla: 'MAT', notaCalculada: null, valores: 1, notaMinima: 10 })).message)
      .toBe('Voto 2: o aluno ainda não tem nota final em MAT.');
    expect(erro(() => ConselhoNotas.exigirVoto(3, { sigla: 'FIS', notaCalculada: 10, valores: 2, notaMinima: 10 })).message)
      .toBe('Voto 3: a nota de FIS já é positiva (10).');
    expect(erro(() => ConselhoNotas.exigirVoto(4, { sigla: 'FIS', notaCalculada: 8, valores: 1, notaMinima: 10 })).message)
      .toBe('Voto 4: em FIS o voto é de 2 (leva a nota 8 a 10).');
    expect([8, 9, 10, null].map((n) => ConselhoNotas.valoresDoVoto(n, 10))).toEqual([2, 1, null, null]);
  });

  it('o acesso mestre do director de turma: só libertado pela direcção pedagógica, só nesse dia e com a acta aberta', () => {
    const hoje = '2027-07-20';
    expect(ConselhoNotas.acessoMestreActivo({ estado: 'aberto', mestre_dia: hoje }, hoje)).toBe(true);
    for (const cn of [null, { estado: 'aberto', mestre_dia: null }, { estado: 'aberto', mestre_dia: '2027-07-19' }, { estado: 'fechado', mestre_dia: hoje }]) {
      expect(ConselhoNotas.acessoMestreActivo(cn, hoje)).toBe(false);
    }
    expect(() => ConselhoNotas.exigirLibertacao({ perfil: 'subdirector_pedagogico' })).not.toThrow();
    expect(erro(() => ConselhoNotas.exigirLibertacao(professor))).toBeInstanceOf(SemPermissao);
    expect(erro(() => ConselhoNotas.exigirDiaPorVir('2027-07-19', hoje))).toBeInstanceOf(RegraViolada);
    expect(() => ConselhoNotas.exigirDiaPorVir(hoje, hoje)).not.toThrow();
    expect(ConselhoNotas.podeVotar(director, {}, false)).toBe(true);
    expect(ConselhoNotas.podeVotar(professor, { ehDirectorTurma: true }, true)).toBe(true);
    expect(ConselhoNotas.podeVotar(professor, { ehDirectorTurma: true }, false)).toBe(false);
    expect(ConselhoNotas.podeVotar(professor, { ehDirectorTurma: false }, true)).toBe(false);
    expect(erro(() => ConselhoNotas.exigirVotacao(false))).toBeInstanceOf(SemPermissao);
  });

  it('recusa estados desconhecidos', () => {
    expect(() => ConselhoNotas.daLinha({ id: 'c1', estado: 'arquivado' })).toThrow(TypeError);
  });
});

describe('AjusteVoto: o voto nas avaliações contínuas', () => {
  const PESOS = [20, 20, 20, 20, 20];
  const tri = (v, outros = {}) => ({ ac: [v, v, null, null, null], mac: v, npp: v, npt: v, soMac: false, ...outros });
  const geral = (trimestres, outros = {}) => AjusteVoto.calcular({ trimestres, pesos: PESOS, escala: 20, minima: 10, classeDeExame: false, ...outros });

  it('média 8, voto 2: 4,5 valores em cada avaliação dos três trimestres dão MT 9,5 e nota 10', () => {
    const a = geral([tri(8), tri(8), tri(8)]);
    expect(a).toEqual({ acrescimo: 4.5, ac: Array(3).fill([12.5, 12.5, null, null, null]), mac: [12.5, 12.5, 12.5] });
    // Só no 3.º trimestre, nem com o MAC no máximo chegava: (8 + 8 + (20 + 8 + 8) / 3) / 3 = 9,33
  });

  it('é o menor acréscimo que chega, e não passa a escala', () => {
    const a = geral([tri(19, { npp: 0, npt: 0 }), tri(8), tri(8)]);
    expect(a.ac[0]).toEqual([20, 20, null, null, null]);
    const nota = (macs, k) => ([[macs[0], 0, 0], [macs[1], 8, 8], [macs[2], 8, 8]].reduce((s, m) => s + m.reduce((x, y) => x + y) / 3, 0) / 3) - k;
    expect(nota(a.mac, 9.5)).toBeGreaterThanOrEqual(-1e-9);
    expect(nota(a.mac.map((m, i) => (i ? m - 0.1 : m)), 9.5)).toBeLessThan(0);
  });

  it('classes de exame do geral: o 3.º trimestre só tem MAC, e a CF conta 40% das avaliações', () => {
    const trimestres = [tri(8), tri(8), tri(8, { npp: null, npt: null, soMac: true })];
    expect(geral(trimestres, { classeDeExame: true, exame: 8 })).toMatchObject({ acrescimo: 6.8 });
    // Com PF 5, as avaliações no máximo não chegam a 10
    expect(geral(trimestres, { classeDeExame: true, exame: 5 })).toBeNull();
  });

  it('primário (0 a 10), pesos diferentes, AV com peso 0 e MAC antigo sem AV', () => {
    expect(geral([tri(4), tri(4), tri(4)], { escala: 10, minima: 5 })).toMatchObject({ acrescimo: 1.5, mac: [5.5, 5.5, 5.5] });
    const semSegunda = geral([tri(8), tri(8), tri(8)], { pesos: [100, 0, 0, 0, 0] });
    expect(semSegunda.ac[0]).toEqual([12.5, 8, null, null, null]);
    const antigo = geral([tri(8, { ac: [null, null, null, null, null] }), tri(8), tri(8)]);
    expect(antigo).toMatchObject({ acrescimo: 4.5, mac: [12.5, 12.5, 12.5] });
    expect(antigo.ac[0]).toEqual([null, null, null, null, null]);
  });

  it('a folga pede o passo seguinte, para um arredondamento da base de dados', () => {
    expect(AjusteVoto.calcular({ trimestres: [tri(8), tri(8), tri(8)], pesos: PESOS, escala: 20, minima: 10, classeDeExame: false }, 1).acrescimo).toBe(4.6);
  });
});

describe('EstadoConselho (State, F4.6)', () => {
  it('aberta: recebe alterações e fecha; fechada: recusa alterações e reabre', () => {
    const aberto = EstadoConselho.de('aberto');
    const fechado = EstadoConselho.de('fechado');
    expect(aberto.aberto).toBe(true);
    expect(aberto.fechar()).toBe(fechado);
    expect(erro(() => aberto.reabrir()).message).toBe('A acta do conselho de notas já está aberta.');
    expect(fechado.aberto).toBe(false);
    expect(fechado.reabrir()).toBe(aberto);
    expect(erro(() => fechado.fechar()).message).toBe('A acta do conselho de notas está fechada. Só o director a pode reabrir.');
    expect(erro(() => fechado.exigirAberto())).toBeInstanceOf(RegraViolada);
  });

  it('diz o mesmo que a base de dados: os mesmos estados, e só a acta aberta aceita votos (migração 011)', () => {
    const sql = readFileSync(new URL('../../migrations/011_conselho_notas.sql', import.meta.url), 'utf8');
    expect(sql).toMatch(/estado\s+text NOT NULL DEFAULT 'aberto' CHECK \(estado IN \('aberto', 'fechado'\)\)/);
    expect(EstadoConselho.valores).toEqual(['aberto', 'fechado']);
    expect(ConselhoNotas.ESTADOS).toEqual(['aberto', 'fechado']);
    // O gatilho votos_so_com_conselho_aberto só deixa mudar votos com o estado 'aberto'
    expect(sql).toMatch(/WHERE id = cid\) <> 'aberto' THEN/);
    expect(EstadoConselho.valores.filter((v) => EstadoConselho.de(v).aberto)).toEqual(['aberto']);
  });
});
