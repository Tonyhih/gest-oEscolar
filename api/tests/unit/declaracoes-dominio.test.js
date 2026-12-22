import { describe, it, expect } from 'vitest';
import { Declaracao, DocumentoEmitido, textoClasse, textoCurso } from '../../src/dominio/documentos/index.js';
import { declaracao } from '../../src/pdf/documentos/declaracao.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

// Declarações de conclusão e de transferência (catálogo: DECL_CONCLUSAO, DECL_TRANSFERENCIA) e o modelo 2.

const fechado = (over = {}) => ({
  tipo: 'notas', trimestresPublicados: [1, 2, 3], situacao: { situacao: 'transita' },
  disciplinas: [{ nome: 'Matemática', notaFinal: 12, trimestres: [11, 12, 13] }, { nome: 'Língua Portuguesa', notaFinal: 15, trimestres: [14, 15, 16] }],
  ...over,
});
const erro = (f) => { try { f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('Declaração de conclusão', () => {
  it('média final = média das notas finais, arredondada (13,5 → 14), e «aprovado(a)»', () => {
    expect(Declaracao.conclusao(fechado())).toMatchObject({ mediaFinal: 14, situacao: 'aprovado(a)' });
  });
  it('recusa antes do fim do ano, com notas em falta, sem aproveitamento ou sem notas numéricas', () => {
    expect(erro(() => Declaracao.conclusao(fechado({ trimestresPublicados: [1, 2] }))).message).toMatch(/ainda não terminou/);
    expect(erro(() => Declaracao.conclusao(fechado({ disciplinas: [{ nome: 'X', notaFinal: null }] }))).message).toMatch(/Faltam notas finais/);
    expect(erro(() => Declaracao.conclusao(fechado({ situacao: { situacao: 'nao_transita' } }))).message).toMatch(/aproveitamento/);
    expect(erro(() => Declaracao.conclusao({ tipo: 'descritiva' })).message).toMatch(/frequência/);
  });
});

describe('Declaração de transferência', () => {
  it('junta as faltas de todos os trimestres por disciplina', () => {
    const t = Declaracao.transferencia({
      tipo: 'notas', situacao: null, disciplinas: fechado().disciplinas,
      faltas: [{ nome: 'Matemática', justificadas: 1, injustificadas: 2 }, { nome: 'Matemática', justificadas: 0, injustificadas: 1 }],
    }, { estado: 'activa' });
    expect(t.situacao).toBe('com a matrícula activa');
    expect(t.linhas).toEqual([
      { nome: 'Matemática', trimestres: [11, 12, 13], faltas: 4 }, { nome: 'Língua Portuguesa', trimestres: [14, 15, 16], faltas: 0 }]);
  });
});

describe('Textos', () => {
  it('classe, curso e nome do ficheiro', () => {
    expect(textoClasse('10')).toBe('10.ª classe');
    expect(textoClasse('INI')).toBe('Iniciação');
    expect(textoCurso({ nome: 'Ciências Humanas', ramo: 'geral' })).toBe(', na área de Ciências Humanas');
    expect(textoCurso({ nome: 'Técnico de Informática', ramo: 'tecnico_profissional' })).toBe(', na especialidade de Técnico de Informática');
    expect(textoCurso(null)).toBe('');
    expect(DocumentoEmitido.nomeFicheiro('declaracao_conclusao', '3/2026')).toBe('declaracao-conclusao-3-2026.pdf');
    expect(DocumentoEmitido.nomeFicheiro('declaracao_notas', '3/2026')).toBe('declaracao-notas-3-2026.pdf');
  });
});

describe('Declarações em PDF', () => {
  const base = {
    escola: { nome: 'Instituto Politécnico do Lubango', municipio: 'Lubango', director: 'Ana Director', provincia: 'Huíla' },
    aluno: { nome: 'Zacarias Mbumba', numeroProcesso: 'HBO-0007' }, dataEmissao: '2026-12-22', numeroTexto: '1/2026', modelo: 2,
    matricula: { anoLectivo: '2026/2027', turma: '13.ª A', turno: 'manha', classe: '13', curso: { nome: 'Técnico de Informática', ramo: 'tecnico_profissional' } },
  };
  it('frequência na 13.ª do técnico: estágio curricular e especialidade', async () => {
    const t = semEspacos(textoPdf(await declaracao({ ...base, tipo: 'frequencia' })));
    expect(t).toContain(semEspacos('a 13.ª classe (estágio curricular), turma 13.ª A, do turno da manhã, na especialidade de Técnico de Informática'));
  });
  it('conclusão: título, média por extenso, comprovativo provisório e notas', async () => {
    const t = semEspacos(textoPdf(await declaracao({ ...base, tipo: 'conclusao', conclusao: Declaracao.conclusao(fechado()) })));
    expect(t).toContain(semEspacos('DECLARAÇÃO DE CONCLUSÃO N.º 1/2026'));
    expect(t).toContain(semEspacos('com a média final de 14 (Catorze) valores, tendo ficado aprovado(a)'));
    expect(t).toContain(semEspacos('comprovativo provisório até à emissão do certificado'));
    expect(t).toContain(semEspacos('15 (quinze)'));
  });
  it('uma declaração guardada antes (sem modelo) sai com o texto de antes', async () => {
    const t = semEspacos(textoPdf(await declaracao({ ...base, modelo: undefined, tipo: 'frequencia' })));
    expect(t).toContain(semEspacos('frequenta, no ano lectivo 2026/2027, a 13.ª A do turno da manhã desta escola'));
  });
});
