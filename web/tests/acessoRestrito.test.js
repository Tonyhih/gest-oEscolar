import { describe, it, expect } from 'vitest';
import { problemaCodigoAcesso } from '../src/util/acessoRestrito.js';

describe('Código de acesso da plataforma', () => {
  it('pede pelo menos 6 caracteres, no máximo 64, e os dois iguais', () => {
    expect(problemaCodigoAcesso('12345', '12345')).toMatch(/pelo menos 6/);
    expect(problemaCodigoAcesso('x'.repeat(65), 'x'.repeat(65))).toMatch(/até 64/);
    expect(problemaCodigoAcesso('Acesso#2026', 'Acesso#2027')).toMatch(/não são iguais/);
    expect(problemaCodigoAcesso('Acesso#2026', 'Acesso#2026')).toBeNull();
    expect(problemaCodigoAcesso(undefined, undefined)).toMatch(/pelo menos 6/);
  });
});
