import { describe, expect, it } from 'vitest';
import { Falta } from '../../src/dominio/faltas/index.js';
import { Conflito, RegraViolada, SemPermissao } from '../../src/dominio/partilhado/erros.js';

// F1.4: a falta de presença e a falta vermelha (disciplinar) no domínio.

const dt = { perfil: 'professor', turmasDirigidas: ['t1'] };
const outro = { perfil: 'professor', turmasDirigidas: ['t2'] };
const falta = (extra = {}) => Falta.daLinha({ id: 'f1', tipo: 'presenca', estado: 'injustificada', turma_id: 't1', ...extra });
const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('Falta', () => {
  it('o director de turma justifica uma falta de presença injustificada', () => {
    const f = falta();
    expect(f.justificar(dt, 'Doença')).toEqual({ estado: 'justificada', motivo: 'Doença' });
    expect(f.estado).toBe('justificada');
  });

  it('só o director de turma justifica, só faltas de presença e só uma vez', () => {
    expect(erro(() => falta().justificar(outro, 'x'))).toBeInstanceOf(SemPermissao);
    expect(erro(() => falta({ tipo: 'disciplinar' }).justificar(dt, 'x')).message)
      .toBe('As faltas vermelhas (disciplinares) não se justificam; só o director as anula.');
    expect(erro(() => falta({ estado: 'justificada' }).justificar(dt, 'x')).message).toBe('Só se justificam faltas injustificadas.');
  });

  it('anula-se uma falta vermelha activa, e só essa', () => {
    const f = falta({ tipo: 'disciplinar' });
    expect(f.anular('Engano')).toEqual({ estado: 'anulada', motivo: 'Engano' });
    expect(erro(() => f.anular('outra vez'))).toBeInstanceOf(RegraViolada);
    expect(erro(() => falta().anular('x')).message).toBe('Só se anulam aqui faltas vermelhas activas.');
  });

  it('uma falta vermelha nova numa aula com outra activa é recusada; com falta de presença ou anulada, não', () => {
    expect(erro(() => Falta.exigirDisciplinarNova(falta({ tipo: 'disciplinar' })))).toBeInstanceOf(Conflito);
    expect(() => Falta.exigirDisciplinarNova(falta({ tipo: 'disciplinar', estado: 'anulada' }))).not.toThrow();
    expect(() => Falta.exigirDisciplinarNova(falta())).not.toThrow();
    expect(() => Falta.exigirDisciplinarNova(null)).not.toThrow();
  });

  it('não se registam faltas no futuro nem na 13.ª classe', () => {
    expect(erro(() => Falta.exigirDataRegistavel('2026-12-22', '2026-12-21')).message).toBe('Não pode registar faltas numa data futura.');
    expect(() => Falta.exigirDataRegistavel('2026-12-21', '2026-12-21')).not.toThrow();
    expect(erro(() => Falta.exigirTurmaComAulas({ apenas_estagio: true }))).toBeInstanceOf(RegraViolada);
    expect(() => Falta.exigirTurmaComAulas({ apenas_estagio: false })).not.toThrow();
  });

  it('recusa tipos e estados desconhecidos', () => {
    expect(() => falta({ tipo: 'atraso' })).toThrow(TypeError);
    expect(() => falta({ estado: 'perdoada' })).toThrow(TypeError);
    expect(falta().paraLinha()).toEqual({ id: 'f1', tipo: 'presenca', estado: 'injustificada' });
  });
});
