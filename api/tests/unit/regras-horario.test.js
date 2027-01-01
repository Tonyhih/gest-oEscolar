import { describe, it, expect } from 'vitest';
import { EspacosHorario, RegrasHorario } from '../../src/dominio/horario/index.js';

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

  it('o que a escola escolheu para o fim do dia vale mais do que o nome, para a mais e para a menos (RF131)', () => {
    expect(RegrasHorario.daDisciplina('História', 'i_ciclo', 'nunca')).toEqual({ fimDoDia: 'nunca', fimDeOrigem: 'livre', extremos: false, oposto: false });
    expect(RegrasHorario.daDisciplina('Matemática', 'i_ciclo', 'livre')).toMatchObject({ fimDoDia: 'livre', fimDeOrigem: 'nunca' });
    expect(RegrasHorario.daDisciplina('Matemática', 'i_ciclo', null).fimDoDia).toBe('nunca');
    const com = (mat, lp) => ({ turmas: [turma({ disciplinas: turma().disciplinas.map((d) => ({ ...d, fimDoDia: { mat, lp }[d.id] })) })] });
    const matNoFim = horario([L(1, 2), L(2, 2)], [L(1, 1), L(2, 1)]);
    expect(validar([matNoFim], com('livre', 'livre'))).not.toThrow();
    expect(validar([matNoFim], com('evitar', 'livre'))).not.toThrow();
    expect(validar([BOM], com('livre', 'nunca'))).toThrow(/Língua Portuguesa não pode ficar no último tempo/);
  });

  it('um horário certo devolve as aulas com o professor da distribuição; a disciplina sem professor fica de fora', () => {
    const aulas = validar([BOM])();
    expect(aulas).toHaveLength(4);
    expect(aulas[0]).toEqual({ turma: 't1', turno: 'manha', dia: 1, tempo: 1, oposto: false, disciplina: 'mat', professor: 'p1' });
  });

  it.each([
    ['Matemática no fim do dia', horario([L(1, 2), L(2, 1)], [L(1, 1), L(2, 2)]), /não pode ficar no último tempo/],
    ['furo da turma', horario([L(1, 1), L(2, 1)], [L(1, 3), L(2, 2)]), /tem um furo/],
    ['duas aulas no mesmo tempo', horario([L(1, 1), L(2, 1)], [L(1, 1), L(2, 2)]), /duas aulas/],
    ['carga por cumprir', horario([L(1, 1)], [L(1, 2), L(2, 1)]), /a carga horária é de 2/],
    ['sábado de manhã numa turma de dia', horario([L(1, 1), L(6, 1)], [L(1, 2), L(6, 2)]), /não tem aulas ao sábado/],
  ])('recusa: %s', (_, h, mensagem) => { expect(validar([h])).toThrow(mensagem); });

  describe('período oposto (RF126, RF127)', () => {
    const ef = (ciclo = 'i_ciclo') => ({ id: 'ef', nome: 'Educação Física', carga: 2, professor: 'p3', ...RegrasHorario.daDisciplina('Educação Física', ciclo) });
    const com = (turno, professor = 'p3') => ({ ...turma({ turno }), disciplinas: [...turma().disciplinas, { ...ef(), professor }] });
    const mais = (lugares, id = 't1') => ({ turma: id, disciplinas: [...BOM.disciplinas, { disciplina: 'ef', lugares }] });
    const O = (dia, tempo) => L(dia, tempo, true);

    it('a Educação Física do I e do II Ciclo é no período oposto; a do ensino primário, no mesmo', () => {
      expect(['primario', 'i_ciclo', 'ii_ciclo'].map((c) => ef(c).oposto)).toEqual([false, true, true]);
      expect(RegrasHorario.daDisciplina('Física', 'ii_ciclo').oposto).toBe(false);
      expect(['manha', 'tarde', 'noite'].map(RegrasHorario.turnoOposto)).toEqual(['tarde', 'manha', 'manha']);
      expect(validar([mais([O(3, 4), O(3, 5)])], { turmas: [com('manha')] })().filter((a) => a.oposto)).toHaveLength(2); // sem furo, em qualquer tempo
      expect(validar([mais([L(1, 3), L(2, 3)])], { turmas: [com('manha')] })).toThrow(/Educação Física dá-se no período oposto \(tarde\)/);
    });

    it('o professor não pode estar à mesma hora numa turma do outro turno', () => {
      const tarde = turma({ id: 't2', designacao: '8.ª A', turno: 'tarde' });
      const turmas = [com('manha', 'p1'), tarde]; // p1 dá Matemática à 8.ª A à tarde, segunda e terça, 1.º tempo
      expect(validar([mais([O(1, 1), O(1, 2)]), { ...BOM, turma: 't2' }], { turmas })).toThrow(/em duas turmas ao mesmo tempo/);
      expect(validar([mais([O(3, 1), O(3, 2)]), { ...BOM, turma: 't2' }], { turmas })).not.toThrow();
    });

    it('outra disciplina também lá pode estar, mas conta para os dois tempos por dia', () => {
      const t = turma({ disciplinas: [{ id: 'lp', nome: 'Língua Portuguesa', carga: 3, professor: 'p2' }] });
      const h = (lugares) => ({ turma: 't1', disciplinas: [{ disciplina: 'lp', lugares }] });
      expect(validar([h([L(1, 1), L(1, 2), O(2, 1)])], { turmas: [t] })).not.toThrow();
      expect(validar([h([L(1, 1), L(1, 2), O(1, 1)])], { turmas: [t] })).toThrow(/mais de 2 tempos/);
      expect(validar([h([L(1, 1), O(2, 1), O(2, 1)])], { turmas: [t] })).toThrow(/duas aulas no mesmo tempo/);
    });
  });

  it('duas fichas com o mesmo nome contam como uma pessoa só: nem à mesma hora, nem num dia em que não pode', () => {
    const turmas = [turma(), turma({ id: 't2', designacao: '7.ª B', disciplinas: turma().disciplinas.map((d) => (d.professor === 'p1' ? { ...d, professor: 'p9' } : { ...d, professor: d.professor && 'p8' })) })];
    const professores = [{ id: 'p1', nome: 'Ana Tavares' }, { id: 'p9', nome: 'ana  távares ' }, { id: 'p2', nome: 'Rui' }, { id: 'p8', nome: 'Eva' }];
    const horarios = [BOM, { ...BOM, turma: 't2' }];
    expect(validar(horarios, { turmas })).not.toThrow(); // sem os nomes, são duas pessoas
    expect(validar(horarios, { turmas, professores })).toThrow(/em duas turmas ao mesmo tempo.*duas fichas com o nome/);
    const outroDia = horario([L(3, 1), L(4, 1)], [L(3, 2), L(4, 2)], 't2');
    expect(validar([BOM, outroDia], { turmas, professores })).not.toThrow();
    expect(validar([BOM, outroDia], { turmas, professores, indisponiveis: new Map([['p1', new Set([3])]]) })).toThrow(/não pode vir/);
  });

  it('recusa mais de dois tempos da mesma disciplina num dia', () => {
    const t = turma({ disciplinas: [{ id: 'lp', nome: 'Língua Portuguesa', carga: 3, professor: 'p2' }] });
    const h = { turma: 't1', disciplinas: [{ disciplina: 'lp', lugares: [0, 1, 2] }] };
    expect(validar([h], { turmas: [t] })).toThrow(/mais de 2 tempos/);
  });

  describe('espaços da escola (RF132)', () => {
    const outra = (turno = 'manha') => turma({ id: 't2', designacao: '7.ª B', turno, disciplinas: turma().disciplinas.map((d) => ({ ...d, professor: d.professor && `${d.professor}b` })) });
    const B = { ...BOM, turma: 't2' };
    const sala = (capacidade, tempos = null) => [{ nome: 'Sala de Informática', capacidade, disciplinas: [{ id: 'lp', tempos }] }];

    it('nunca mais turmas do que as que lá cabem, e diz qual é o espaço, quem e quando', () => {
      const turmas = [turma(), outra()];
      expect(validar([BOM, B], { turmas })).not.toThrow();
      expect(validar([BOM, B], { turmas, espacos: sala(2) })).not.toThrow();
      expect(validar([BOM, B], { turmas, espacos: sala(1) }))
        .toThrow('Sala de Informática: 7.ª A e 7.ª B ficam lá ao mesmo tempo (segunda, 2.º tempo da manhã) e só cabe 1 turma.');
      expect(validar([BOM, B], { turmas: [turma(), outra('tarde')], espacos: sala(1) })).not.toThrow();
    });

    it('duas disciplinas do mesmo espaço contam juntas', () => {
      const trocada = horario([L(1, 1), L(3, 1)], [L(1, 2), L(3, 2)], 't2');
      const espacos = [{ nome: 'Laboratório', capacidade: 1, disciplinas: [{ id: 'lp' }, { id: 'mat' }] }];
      expect(validar([BOM, trocada], { turmas: [turma(), outra()], espacos })).toThrow(/Laboratório: .* \(segunda, 1\.º tempo da manhã\)/);
    });

    it('com um só tempo no espaço, conta o primeiro da semana', () => {
      const turmas = [turma(), outra()];
      const terca = horario([L(2, 1), L(3, 1)], [L(2, 2), L(3, 2)], 't2'); // a 7.ª A está lá à segunda; a 7.ª B, à terça
      expect(validar([BOM, terca], { turmas, espacos: sala(1, 1) })).not.toThrow();
      expect(validar([BOM, terca], { turmas, espacos: sala(1) })).toThrow(/terça, 2\.º tempo/);
      expect(EspacosHorario.lugaresNoEspaco([0, 7, 8], 2)).toEqual([7, 8]); // um par não se parte
    });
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
