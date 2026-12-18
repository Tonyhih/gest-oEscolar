import { describe, it, expect } from 'vitest';
import { problemaPalavraPasse } from '@/util/palavraPasse.js';
import { problemaPalavraPasse as daApi } from '../../api/src/validacao/palavraPasse.js';

// A regra do front-end é uma cópia da regra da API: as duas têm de dar a mesma resposta.
const AMOSTRAS = ['curta', '12345678', '87654321', 'abcdefgh', 'aaaaaaaa', 'abababab', '12341234', 'password', 'Angola2026',
  'Senha@123', 'pjschool1', 'Teste#2026', 'Mukanda#2027', 'kianda-do-mar', 'Kilamba 2026', '9 de Abril de 2026',
  `Kianda#${'x'.repeat(65)}`, `Kianda#${'x'.repeat(66)}`, `Kianda#${'ã'.repeat(33)}`];

describe('palavra-passe fraca', () => {
  it.each(AMOSTRAS)('«%s»: a mesma resposta no front-end e na API', (p) => {
    expect(problemaPalavraPasse(p)).toBe(daApi(p));
  });
  it('avisa antes de enviar', () => {
    expect(problemaPalavraPasse('12345678')).toMatch(/sequências/);
    expect(problemaPalavraPasse('Angola2026')).toMatch(/atacante/);
    expect(problemaPalavraPasse('Kilamba 2026')).toBeNull();
  });
});
