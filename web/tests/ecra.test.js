import { describe, it, expect, vi } from 'vitest';
import { chaveEcra, mostrarNoEcra } from '../src/util/ecra.js';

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

describe('mostrarNoEcra', () => {
  it('leva a página até ao formulário que acabou de abrir, e não falha se ele não existir', async () => {
    const titulo = document.createElement('h2');
    titulo.id = 'edicao-titulo';
    titulo.scrollIntoView = vi.fn();
    document.body.appendChild(titulo);
    await mostrarNoEcra('edicao-titulo');
    expect(titulo.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    titulo.remove();
    await expect(mostrarNoEcra('edicao-titulo')).resolves.toBeUndefined();
  });
});
