import { describe, it, expect } from 'vitest';
import { filtrarTurmas, FILTROS_TURMAS } from '../src/util/filtroTurmas.js';

const turmas = [
  { id: 'a', directorTurmaId: 'p1', totalAlunos: 40, capacidade: 40 },
  { id: 'b', directorTurmaId: null, totalAlunos: 10, capacidade: 40 },
  { id: 'c', totalAlunos: 41, capacidade: 40 },
];

describe('filtrarTurmas', () => {
  it('sem director de turma', () => expect(filtrarTurmas(turmas, 'sem-dt').map((t) => t.id)).toEqual(['b', 'c']));
  it('cheias', () => expect(filtrarTurmas(turmas, 'cheias').map((t) => t.id)).toEqual(['a', 'c']));
  it('sem filtro ou filtro desconhecido: todas', () => {
    expect(filtrarTurmas(turmas, '')).toHaveLength(3);
    expect(filtrarTurmas(turmas, 'outro')).toHaveLength(3);
    expect(FILTROS_TURMAS.outro).toBeUndefined();
  });
});
