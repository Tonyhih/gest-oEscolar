import { describe, it, expect } from 'vitest';
import { ACCOES, ENTIDADES, nomeEntidade } from '../src/util/auditoria.js';
import { lerPreco, motivoSemNota, referenciaSugerida, textoConfirmacaoNota, textoConfirmacaoPagamento, valorCobranca } from '../src/util/cobranca.js';

describe('Cobrança da plataforma', () => {
  it('lê preços escritos de várias formas', () => {
    expect(lerPreco('1500')).toBe(1500);
    expect(lerPreco('1 500,50')).toBe(1500.5);
    expect(lerPreco('1.500,50')).toBe(1500.5);
    expect(lerPreco('1500.5')).toBe(1500.5);
    expect(lerPreco('2 000 Kz')).toBe(2000);
    expect(lerPreco('')).toBeNull();
    expect(lerPreco('  ')).toBeNull();
    expect(lerPreco('-3')).toBeNaN();
    expect(lerPreco('10,555')).toBeNaN();
    expect(lerPreco('abc')).toBeNaN();
  });

  it('calcula o valor a cobrar com 2 casas', () => {
    expect(valorCobranca(40, 1250.5)).toBe(50020);
    expect(valorCobranca(3, 0.1)).toBe(0.3);
    expect(valorCobranca(0, 1000)).toBe(0);
  });

  it('diz porque não se pode gerar a nota', () => {
    expect(motivoSemNota({ precoAluno: 0, alunosMatriculados: 10 })).toMatch(/preço/);
    expect(motivoSemNota({ precoAluno: 100, alunosMatriculados: 0 })).toMatch(/alunos/);
    expect(motivoSemNota({ precoAluno: 100, alunosMatriculados: 10 })).toBeNull();
  });

  it('sugere o mês corrente como referência', () => {
    expect(referenciaSugerida(new Date(2026, 11, 20))).toBe('Dezembro de 2026');
    expect(referenciaSugerida(new Date(2027, 0, 1))).toBe('Janeiro de 2027');
  });

  it('textos de confirmação', () => {
    const kz = (v) => `${v} Kz`;
    const t = textoConfirmacaoNota({ escola: 'Escola A', alunos: 40, preco: 1000, total: 40000, referencia: 'Dezembro de 2026', kz });
    expect(t).toContain('"Escola A" (Dezembro de 2026)');
    expect(t).toContain('40 alunos matriculados × 1000 Kz = 40000 Kz');
    expect(textoConfirmacaoNota({ escola: 'E', alunos: 1, preco: 5, total: 5, referencia: 'R', kz })).toContain('1 aluno matriculado');
    expect(textoConfirmacaoPagamento({ numeroTexto: 'NC 1/2026', escola: 'E', paga: true })).toMatch(/como paga/);
    expect(textoConfirmacaoPagamento({ numeroTexto: 'NC 1/2026', escola: 'E', paga: false })).toMatch(/não paga/);
  });
});

describe('Nomes da auditoria', () => {
  it('tem nome para os registos da cobrança e das palavras-passe', () => {
    for (const a of ['actualizar_definicoes', 'preco_aluno_plataforma', 'definir_preco_aluno', 'emitir_nota_cobranca',
      'nota_cobranca_paga', 'nota_cobranca_por_pagar', 'redefinir_palavra_passe_director', 'abrir_acesso_restrito',
      'acesso_restrito_recusado']) expect(ACCOES[a]).toBeTypeOf('string');
    expect(ENTIDADES.nota_cobranca).toBe('Notas de cobrança');
    expect(nomeEntidade('plataforma')).toBe('Definições da plataforma');
    expect(nomeEntidade('desconhecida')).toBe('desconhecida');
  });
});
