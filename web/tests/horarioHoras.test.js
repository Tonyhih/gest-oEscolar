import { describe, expect, it } from 'vitest';
import { horasDoDia, horasDoTurno } from '@/dominio/horario/horas.js';
import { choquesDeSala, salasLivres, semSalaAoSabado } from '@/dominio/horario/salas.js';
import { HorasTempos } from '../../api/src/dominio/horario/index.js';

describe('horas dos tempos (RF121)', () => {
  it('a conta da página é a da API', () => {
    const api = new HorasTempos();
    for (const t of ['manha', 'tarde', 'noite']) expect(horasDoTurno(api.json()[t])).toEqual(api.textos(t));
    expect(horasDoDia(api.json().manha)).toBe('7h30–12h40');
    expect(horasDoTurno({ ...api.json().manha, duracao: '' })).toEqual([]);
  });
});

describe('salas (RF122)', () => {
  const g = (...lugares) => Array.from({ length: 36 }, (_, l) => (lugares.includes(l) ? 0 : -1));
  const turma = (designacao, turno, sala) => ({ designacao, turno, sala });
  const p = { turmas: [turma('M', 0, '3'), turma('N', 2, ' 3 '), turma('T', 1, '10'), turma('M2', 0, '4'), turma('N2', 2, '')] };

  it('à semana, turnos diferentes não chocam; ao sábado, sim', () => {
    expect(choquesDeSala(p, [g(0), g(0), g(0), g(0), g(0)])).toEqual([]);
    expect(choquesDeSala(p, [g(0, 30, 31), g(0, 30, 31), g(0), g(0), g(0)])).toEqual([{ sala: '3', turmas: [0, 1], dias: [5] }]);
  });

  it('no mesmo turno, a mesma sala choca nos dias em que as duas têm aulas', () => {
    const q = { turmas: [turma('A', 0, 'Lab'), turma('B', 0, 'lab'), turma('C', 0, 'LAB')] };
    expect(choquesDeSala(q, [g(0, 6), g(0, 6), g(6)]).map((c) => [c.turmas, c.dias])).toEqual([[[0, 1], [0, 1]], [[0, 2], [1]], [[1, 2], [1]]]);
  });

  it('as salas livres são as que ninguém usa nos momentos da turma', () => {
    // A noite precisa de sala à noite e ao sábado: a 4 está ocupada ao sábado, a 10 não
    expect(salasLivres(p, [g(0, 30), g(0, 30), g(0), g(0, 30), g(0)], 1)).toEqual(['10']);
    expect(semSalaAoSabado(p, [g(0), g(30), g(0), g(0), g(30)])).toEqual([4]);
  });
});
