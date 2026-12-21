import { describe, expect, it } from 'vitest';
import { NotaCobrancaEscola } from '../../src/dominio/financas/index.js';
import { RegraViolada } from '../../src/dominio/partilhado/erros.js';

// F1.5: a nota de cobrança da plataforma a uma escola, com o Dinheiro.

const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('NotaCobrancaEscola', () => {
  it('total = alunos × preço por aluno, ao cêntimo', () => {
    expect(NotaCobrancaEscola.emitir({ alunos: 26, precoAluno: '150.50' })).toEqual({ alunos: 26, precoAluno: 150.5, total: 3913 });
    expect(NotaCobrancaEscola.emitir({ alunos: 3, precoAluno: 1.15 }).total).toBe(3.45);
  });

  it('recusa sem preço por aluno ou sem alunos', () => {
    expect(erro(() => NotaCobrancaEscola.emitir({ alunos: 10, precoAluno: null }))).toBeInstanceOf(RegraViolada);
    expect(erro(() => NotaCobrancaEscola.emitir({ alunos: 10, precoAluno: 0 })).message)
      .toBe('Defina o preço por aluno (da plataforma ou desta escola) antes de gerar a nota de cobrança.');
    expect(erro(() => NotaCobrancaEscola.emitir({ alunos: 0, precoAluno: 100 })).message)
      .toBe('Esta escola não tem alunos matriculados no ano lectivo activo: não há nada a cobrar.');
  });

  it('número da nota', () => {
    expect(NotaCobrancaEscola.numeroTexto({ numero: 7, ano: 2026 })).toBe('NC 7/2026');
  });

  it('regista o pagamento (hoje por omissão) e volta a por pagar', () => {
    const n = NotaCobrancaEscola.daLinha({ id: 'n1', estado: 'por_pagar', pago_em: null });
    expect(n.registarPagamento({ paga: true, hoje: '2026-12-21', limite: '2026-12-22' })).toEqual({ estado: 'paga', pagoEm: '2026-12-21' });
    expect(n.registarPagamento({ paga: true, data: '2026-12-22', hoje: '2026-12-21', limite: '2026-12-22' }).pagoEm).toBe('2026-12-22');
    expect(n.registarPagamento({ paga: false, hoje: '2026-12-21', limite: '2026-12-22' })).toEqual({ estado: 'por_pagar', pagoEm: null });
    expect(n.paraLinha()).toEqual({ id: 'n1', estado: 'por_pagar', pago_em: null });
  });

  it('a data do pagamento não pode passar o limite', () => {
    const n = NotaCobrancaEscola.daLinha({ id: 'n1', estado: 'por_pagar' });
    expect(erro(() => n.registarPagamento({ paga: true, data: '2026-12-23', hoje: '2026-12-21', limite: '2026-12-22' })).message)
      .toBe('A data do pagamento não pode ser depois de hoje.');
    expect(n.estado).toBe('por_pagar');
  });

  it('recusa estados desconhecidos', () => {
    expect(() => NotaCobrancaEscola.daLinha({ id: 'n1', estado: 'anulada' })).toThrow(TypeError);
  });
});
