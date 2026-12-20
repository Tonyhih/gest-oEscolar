import { describe, it, expect } from 'vitest';
import { chaveEcra } from '../src/util/ecra.js';

describe('chaveEcra', () => {
  it('muda quando muda a disciplina ou a turma no caminho', () => {
    const mat = chaveEcra({ name: 'notas', path: '/turmas/1/notas/mat' });
    const fis = chaveEcra({ name: 'notas', path: '/turmas/1/notas/fis' });
    const outra = chaveEcra({ name: 'notas', path: '/turmas/2/notas/mat' });
    expect(mat).not.toBe(fis);
    expect(mat).not.toBe(outra);
  });

  it('não muda quando muda só a query (filtros e separadores)', () => {
    expect(chaveEcra({ name: 'faltas', path: '/turmas/1/faltas', query: { disciplina: 'a' } }))
      .toBe(chaveEcra({ name: 'faltas', path: '/turmas/1/faltas', query: { disciplina: 'b' } }));
  });
});
