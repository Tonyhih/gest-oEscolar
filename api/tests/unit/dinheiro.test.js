import { describe, expect, it } from 'vitest';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { Dinheiro as DoIndiceFinancas } from '../../src/dominio/financas/index.js';

// F0.8: o Dinheiro passou para dominio/partilhado/ e os serviços de finanças e de cobrança fazem as contas com ele.

describe('Dinheiro (partilhado)', () => {
  it('continua a ser o mesmo Dinheiro exportado pelo domínio das finanças', () => {
    expect(DoIndiceFinancas).toBe(Dinheiro);
  });

  it('soma valores em Kz (números ou textos do numeric) sem erros de vírgula flutuante', () => {
    expect(Dinheiro.somarKwanzas([0.1, 0.2]).kwanzas).toBe(0.3);
    expect(Dinheiro.somarKwanzas(['1500.50', 250.25, '0.00']).kwanzas).toBe(1750.75);
    expect(Dinheiro.somarKwanzas([]).kwanzas).toBe(0);
    expect(Dinheiro.somarKwanzas([null, 10]).kwanzas).toBe(10); // como Number(null) = 0
  });

  it('multiplica por um número inteiro em cêntimos (preço por aluno vezes os alunos)', () => {
    expect(Dinheiro.kwanzas(1.15).vezes(3).kwanzas).toBe(3.45);
    expect(Dinheiro.kwanzas('150.50').vezes(0).kwanzas).toBe(0);
    expect(() => Dinheiro.kwanzas(10).vezes(1.5)).toThrow(TypeError);
  });

  it('opcional deixa em falta o que vem em falta', () => {
    expect(Dinheiro.opcional(null)).toBeNull();
    expect(Dinheiro.opcional(undefined)).toBeNull();
    expect(Dinheiro.opcional('12.30').kwanzas).toBe(12.3);
    expect(Dinheiro.opcional(0).kwanzas).toBe(0);
  });
});
