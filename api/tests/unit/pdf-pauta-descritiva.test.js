import { describe, it, expect } from 'vitest';
import { pautaDescritiva } from '../../src/pdf/documentos/pautaDescritiva.js';

// RN21: a pauta final da Iniciação em PDF. Os textos podem ter até 2000 caracteres e não podem partir a tabela.
const dados = (linhas) => ({
  escola: { nome: 'Escola Teste', provincia: 'Huíla', director: 'Director Teste' }, anoLectivo: '2026/2027',
  turma: 'Iniciação A', turno: 'Manhã', hoje: '2026-12-24', linhas,
});
const linha = (i, texto) => ({ nome: `Aluno Teste ${i}`, avaliacoes: { 1: texto, 2: texto, 3: null }, situacao: 'pendente' });
const paginas = (b) => (b.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('Pauta final da Iniciação em PDF', () => {
  it('uma turma de 40 alunos com textos curtos cabe em duas folhas', async () => {
    const pdf = await pautaDescritiva(dados(Array.from({ length: 40 }, (_, i) => linha(i + 1, 'Bom aproveitamento'))));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(paginas(pdf)).toBe(2);
  });

  it('textos no limite (2000 caracteres, largos ou com muitas linhas) cabem numa folha por aluno', async () => {
    const pdf = await pautaDescritiva(dados([linha(1, 'MAIÚSCULA '.repeat(200)), linha(2, 'a\n'.repeat(1000)), linha(3, 'progresso '.repeat(200))]));
    expect(paginas(pdf)).toBeLessThanOrEqual(5);
  });
});
