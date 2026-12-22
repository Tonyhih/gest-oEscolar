import { describe, it, expect } from 'vitest';
import { classeComCurso, ramoEscolhivel } from '@/util/cursos.js';

describe('Classes com curso', () => {
  it('o II Ciclo e o técnico-profissional têm curso; o Primário e o I Ciclo geral não', () => {
    expect(classeComCurso({ ciclo: 'ii_ciclo', ramo: 'geral' })).toBe(true);
    expect(classeComCurso({ ciclo: 'i_ciclo', ramo: 'tecnico_profissional' })).toBe(true);
    expect(classeComCurso({ ciclo: 'i_ciclo', ramo: 'geral' })).toBe(false);
    expect(classeComCurso({ ciclo: 'primario', ramo: 'geral' })).toBe(false);
    expect(classeComCurso(undefined)).toBe(false);
  });
  it('o ramo escolhe-se no I e no II Ciclo, menos na 13.ª', () => {
    expect(ramoEscolhivel('7', 'i_ciclo')).toBe(true);
    expect(ramoEscolhivel('10', 'ii_ciclo')).toBe(true);
    expect(ramoEscolhivel('13', 'ii_ciclo')).toBe(false);
    expect(ramoEscolhivel('5', 'primario')).toBe(false);
  });
});
