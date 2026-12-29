import { describe, it, expect } from 'vitest';
import { RegrasHorario } from '../../src/dominio/horario/index.js';

const L = RegrasHorario.lugar;
const turma = (extra = {}) => ({ id: 't1', designacao: '7.ª A', turno: 'manha', disciplinas: [
  { id: 'mat', nome: 'Matemática', carga: 2, professor: 'p1' }, { id: 'lp', nome: 'Língua Portuguesa', carga: 2, professor: 'p2' },
  { id: 'sem', nome: 'Inglês', carga: 3, professor: null }], ...extra });
const horario = (mat, lp, id = 't1') => ({ turma: id, disciplinas: [{ disciplina: 'mat', lugares: mat }, { disciplina: 'lp', lugares: lp }] });
const validar = (horarios, o = {}) => () => RegrasHorario.exigirValido({ turmas: [turma()], horarios, indisponiveis: new Map(), aulasAoSabado: false, ...o });
const BOM = horario([L(1, 1), L(2, 1)], [L(1, 2), L(2, 2)]);

describe('RegrasHorario', () => {
  it('sabe pelo nome o que cada disciplina pede; Educação Física não é Física', () => {
    const fim = (n) => RegrasHorario.daDisciplina(n).fimDoDia;
    expect(['Matemática', 'MATEMÁTICA I', 'Física', 'Química Orgânica', 'Educação Física', 'História'].map(fim))
      .toEqual(['nunca', 'nunca', 'evitar', 'evitar', 'livre', 'livre']);
    expect(RegrasHorario.daDisciplina('Educação Física').extremos).toBe(true);
  });

  it('um horário certo devolve as aulas com o professor da distribuição; a disciplina sem professor fica de fora', () => {
    const aulas = validar([BOM])();
    expect(aulas).toHaveLength(4);
    expect(aulas[0]).toEqual({ turma: 't1', turno: 'manha', dia: 1, tempo: 1, disciplina: 'mat', professor: 'p1' });
  });

  it.each([
    ['Matemática no fim do dia', horario([L(1, 2), L(2, 1)], [L(1, 1), L(2, 2)]), /não pode ficar no último tempo/],
    ['furo da turma', horario([L(1, 1), L(2, 1)], [L(1, 3), L(2, 2)]), /tem um furo/],
    ['duas aulas no mesmo tempo', horario([L(1, 1), L(2, 1)], [L(1, 1), L(2, 2)]), /duas aulas/],
    ['carga por cumprir', horario([L(1, 1)], [L(1, 2), L(2, 1)]), /a carga horária é de 2/],
    ['sábado de manhã numa turma de dia', horario([L(1, 1), L(6, 1)], [L(1, 2), L(6, 2)]), /não tem aulas ao sábado/],
  ])('recusa: %s', (_, h, mensagem) => { expect(validar([h])).toThrow(mensagem); });

  it('recusa mais de dois tempos da mesma disciplina num dia', () => {
    const t = turma({ disciplinas: [{ id: 'lp', nome: 'Língua Portuguesa', carga: 3, professor: 'p2' }] });
    const h = { turma: 't1', disciplinas: [{ disciplina: 'lp', lugares: [0, 1, 2] }] };
    expect(validar([h], { turmas: [t] })).toThrow(/mais de 2 tempos/);
  });

  it('recusa o dia em que o professor não pode, e turmas ou disciplinas que não conhece', () => {
    expect(validar([BOM], { indisponiveis: new Map([['p1', new Set([2])]]) })).toThrow(/não pode vir/);
    expect(validar([BOM, { turma: 'outra', disciplinas: [] }])).toThrow(/não são deste ano/);
    expect(validar([{ turma: 't1', disciplinas: [{ disciplina: 'x', lugares: [0] }] }])).toThrow(/a distribuição mudou/);
  });

  it('o mesmo professor: turnos diferentes podem ter o mesmo tempo durante a semana, mas não ao sábado', () => {
    const turmas = [turma(), turma({ id: 't2', designacao: '7.ª B', turno: 'noite' })];
    expect(validar([BOM, { ...BOM, turma: 't2' }], { turmas })).not.toThrow();
    const sabado = horario([L(6, 1), L(1, 1)], [L(6, 2), L(1, 2)]);
    expect(validar([sabado, { ...sabado, turma: 't2' }], { turmas, aulasAoSabado: true })).toThrow(/em duas turmas ao mesmo tempo/);
  });
});
