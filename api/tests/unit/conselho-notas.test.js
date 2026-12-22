import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ConselhoNotas, EstadoConselho } from '../../src/dominio/conselho/index.js';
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

  it('um voto precisa da nota final e não passa a escala', () => {
    expect(() => ConselhoNotas.exigirVoto(1, { sigla: 'MAT', notaCalculada: 9, valores: 1, escalaMaxima: 20 })).not.toThrow();
    expect(erro(() => ConselhoNotas.exigirVoto(2, { sigla: 'MAT', notaCalculada: null, valores: 1, escalaMaxima: 20 })).message)
      .toBe('Voto 2: o aluno ainda não tem nota final em MAT.');
    expect(erro(() => ConselhoNotas.exigirVoto(3, { sigla: 'FIS', notaCalculada: 19, valores: 2, escalaMaxima: 20 })).message)
      .toBe('Voto 3: a nota de FIS passaria de 20 (nota 19 + 2).');
  });

  it('recusa estados desconhecidos', () => {
    expect(() => ConselhoNotas.daLinha({ id: 'c1', estado: 'arquivado' })).toThrow(TypeError);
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
