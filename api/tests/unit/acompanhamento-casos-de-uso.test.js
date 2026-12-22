import { describe, it, expect } from 'vitest';
import { ObterAcompanhamento, AproveitamentoPdf, trimestreCorrente } from '../../src/aplicacao/acompanhamento/index.js';
import { Acompanhamento, agregado } from '../../src/dominio/acompanhamento/index.js';

// Fase 3: o acompanhamento pedagógico com consultas falsas (sem base de dados). O teste de integração
// subdirectores-ferramentas continua a provar o resultado visto de fora.

const dir = { id: 'd1', perfil: 'director', escolaId: 'e1' };

function acompanhamentoFalso({ ano = { id: 'a1', designacao: '2026/2027' } } = {}) {
  const registo = { auditoria: [], pdf: [] };
  const consultas = {
    anoActivo: async () => ano,
    trimestres: async () => [
      { numero: 1, inicio: '2026-09-01', fim: '2026-12-15', aberto: false },
      { numero: 2, inicio: '2027-01-05', fim: '2027-04-10', aberto: true },
    ],
    turmas: async () => [
      { id: 't1', nome: 'A', turno: 'manha', classeCodigo: '10', classe: '10.ª Classe', ordem: 10, cursoSigla: 'CFB', notaMinimaAprovacao: '10', minimoNegativa: '7', maxNegativas: 2, classeDeExame: false, semNotas: false, publicado: false, alunos: 2 },
      { id: 't2', nome: 'B', turno: 'tarde', classeCodigo: '13', classe: '13.ª Classe', ordem: 13, semNotas: true, publicado: false, alunos: 1, notaMinimaAprovacao: '10' },
    ],
    celulasDoLancamento: async (ids) => (ids.includes('t1') ? [
      { turmaId: 't1', id: 'mat', sigla: 'MAT', nome: 'Matemática', professor: 'Rui', professorUtilizador: 'u9', professorTelefone: '923 456 789', comMedia: 1 },
      { turmaId: 't1', id: 'fis', sigla: 'FIS', nome: 'Física', professor: null, comMedia: 2 },
    ] : []),
    mts: async () => [
      { matriculaId: 'm1', turmaId: 't1', disciplinaId: 'mat', sigla: 'MAT', nome: 'Matemática', mt: '8' },
      { matriculaId: 'm1', turmaId: 't1', disciplinaId: 'fis', sigla: 'FIS', nome: 'Física', mt: '14' },
      { matriculaId: 'm2', turmaId: 't1', disciplinaId: 'fis', sigla: 'FIS', nome: 'Física', mt: '12' },
    ],
    limiteFaltas: async () => 3,
    alunosActivos: async () => [
      { matricula: 'm1', turmaId: 't1', id: 'al1', nome: 'Ana', numeroProcesso: '1' },
      { matricula: 'm2', turmaId: 't1', id: 'al2', nome: 'Bia', numeroProcesso: '2' },
    ],
    chaves: async () => new Set(['t1:mat']),
    faltas: async () => [],
  };
  const deps = {
    // publicar guarda o que o observador da auditoria gravaria
    repositorio: { consultas, publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))) },
    risco: { motivosDeRisco: (regras, mts) => mts.filter((m) => m.mt < regras.notaMinimaAprovacao && m.chave).map((m) => `Negativa em disciplina-chave (${m.sigla})`) },
    relogio: { hoje: () => '2027-02-01' },
    camel: (x) => x,
    ligacao: 'ligacao',
    cabecalho: { dadosEscola: async () => ({ nome: 'Escola' }) },
    pdf: { aproveitamentoEscola: async (d) => { registo.pdf.push(d); return 'PDF'; } },
  };
  return { deps, registo };
}

describe('Acompanhamento (domínio)', () => {
  it('trimestre corrente pela data e agregados', () => {
    const ts = [{ numero: 1, inicio: '2026-09-01', fim: '2026-12-15', aberto: false }, { numero: 2, inicio: '2027-01-05', fim: '2027-04-10', aberto: false }];
    expect([trimestreCorrente(ts, '2027-02-10'), trimestreCorrente(ts, '2026-12-28'), trimestreCorrente([], '2027-01-01')]).toEqual([2, 1, 1]);
    expect(agregado([8, 14, 12], 10)).toEqual({ avaliados: 3, positivas: 2, percentagem: 67, media: 11.3 });
    expect(Acompanhamento.semAno().lancamento).toBeNull();
  });
});

describe('ObterAcompanhamento', () => {
  it('sem ano activo devolve tudo vazio', async () => {
    expect(await new ObterAcompanhamento(acompanhamentoFalso({ ano: null }).deps).executar(dir)).toEqual(Acompanhamento.semAno());
  });

  it('lançamento, aproveitamento e risco do trimestre em curso', async () => {
    const r = await new ObterAcompanhamento(acompanhamentoFalso().deps).executar(dir);
    expect(r.trimestre).toBe(2);
    expect(r.lancamento).toMatchObject({ prazo: '2027-04-10', aberto: true, diasParaFechar: 68, percentagem: 75, emFalta: 1, disciplinasEmAtraso: 1, turmas: 1 });
    expect(r.lancamento.linhas[0]).toMatchObject({ turma: { designacao: '10.ª A – CFB – Manhã' }, professor: { nome: 'Rui', telefoneNormalizado: '244923456789' }, emFalta: 1 });
    expect(r.aproveitamento.escola).toEqual({ avaliados: 3, positivas: 2, percentagem: 67 });
    expect(r.aproveitamento.maisFracas.map((d) => d.sigla)).toEqual(['MAT']);
    expect(r.emRisco).toEqual([{ aluno: { id: 'al1', nome: 'Ana', numeroProcesso: '1' }, turma: { id: 't1', designacao: '10.ª A – CFB – Manhã' }, classe: '10', motivos: ['Negativa em disciplina-chave (MAT)'] }]);
  });

  it('o PDF de aproveitamento fica na auditoria', async () => {
    const { deps, registo } = acompanhamentoFalso();
    expect(await new AproveitamentoPdf(deps).executar(dir, { trimestre: 1 })).toBe('PDF');
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', entidade: 'escola', accao: 'exportar_aproveitamento' });
    expect(registo.pdf[0]).toMatchObject({ escola: { nome: 'Escola' }, anoLectivo: '2026/2027', trimestre: 1, emRisco: 1 });
  });
});
