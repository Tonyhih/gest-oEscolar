import { describe, it, expect, vi } from 'vitest';
import { novoDocumento, tabela } from '../../src/pdf/base.js';
import { relatorioConselho } from '../../src/pdf/documentos/relatorioConselho.js';

const COLUNAS = [{ titulo: 'Aluno', largura: 90, alinhar: 'left' }, { titulo: 'Final', largura: 40 }];
const COMPRIDO = 'Domingos António Fernandes Tchikuteny Kapitango';
const textos = (doc) => { const f = vi.spyOn(doc, 'text'); return () => f.mock.calls; };

describe('tabela com o texto inteiro (relatório do conselho)', () => {
  it('um nome comprido passa de linha e a linha cresce; sem a opção, tudo fica como estava', () => {
    const doc = novoDocumento({ titulo: 't' });
    const curta = tabela(doc, { x: 40, y: 40, colunas: COLUNAS, linhas: [[COMPRIDO, 10]] });
    expect(curta.fim).toBe(70);
    const chamadas = textos(doc);
    const inteira = tabela(doc, { x: 40, y: 40, colunas: COLUNAS, linhas: [[COMPRIDO, 10], ['Ana', 12]], textoInteiro: true });
    expect(inteira.fim).toBeGreaterThan(85);
    expect(chamadas().find(([t]) => t === COMPRIDO)[3]).not.toHaveProperty('ellipsis');
  });

  it('o cabeçalho repete-se em cada página', () => {
    const doc = novoDocumento({ titulo: 't' });
    const chamadas = textos(doc);
    tabela(doc, { x: 40, y: 40, colunas: COLUNAS, linhas: Array.from({ length: 100 }, (_, i) => [`Aluno ${i}`, 10]), textoInteiro: true });
    const paginas = doc.bufferedPageRange().count;
    expect(paginas).toBeGreaterThan(1);
    expect(chamadas().filter(([t]) => t === 'Aluno')).toHaveLength(paginas);
  });
});

describe('relatório do conselho em PDF', () => {
  it('gera o documento com quem autorizou, os votos e as notas alteradas', async () => {
    const zero = { total: 0, M: 0, F: 0 };
    const pdf = await relatorioConselho({
      escola: { nome: 'Escola Fictícia', provincia: 'Huíla', director: 'Ana Fictícia' }, anoLectivo: '2026/2027', turma: '8.ª A', turno: 'Manhã', directorTurma: 'Beto Fictício',
      estado: 'fechado', conselho: { data: '2026-12-25', fechadoPor: 'Beto Fictício', fechadoEm: '2026-12-25T15:30:00Z', observacoes: null },
      autorizacao: { por: 'Maria da Conceição dos Santos Fictícia', perfil: 'subdirector_pedagogico', em: '2026-12-25T07:05:00Z', dia: '2026-12-25' },
      movimento: { matriculados: zero, desistentes: zero, transferidos: zero, avaliados: zero, anuladas: 0 },
      aproveitamento: { aprovados: zero, reprovados: zero, pendentes: zero, percentagemAprovados: null },
      votos: { alunosVotados: 1, disciplinasVotadas: 1, valoresVotados: 2, aprovadosPorVoto: [], lista: [{ aluno: COMPRIDO, sigla: 'FIS', notaCalculada: 8, valores: 2, acrescimo: 4.5, notaFinal: 10, justificacao: 'Esforço '.repeat(20) }] },
      notasAlteradas: [{ aluno: COMPRIDO, sigla: 'FIS', trimestre: 3, campo: 'AV1', de: null, para: 11, justificacao: 'Decisão do conselho de notas' }],
      porDisciplina: [], reprovados: [], desistentes: [], transferidos: [], pendentes: [], presentes: [], emitidoPor: 'Beto Fictício',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
