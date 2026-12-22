import { describe, it, expect } from 'vitest';
import { PainelDirectorTurma, ContactosTurma, ListaReuniaoPdf } from '../../src/aplicacao/direccaoTurma/DireccaoTurma.js';
import { DireccaoTurma, motivosDeRisco } from '../../src/dominio/direccaoTurma/index.js';
import { nota } from '../../src/util/extenso.js';

// Fase 3: o painel do director de turma com consultas falsas (sem base de dados). O teste de integração
// direccao-turma continua a provar o painel, os contactos e a lista vistos de fora.

const dt = { id: 'p1', perfil: 'professor', escolaId: 'e1', turmasDirigidas: ['t1'] };
const outroProf = { ...dt, id: 'p2', turmasDirigidas: [] };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

const turma = (u) => ({
  id: 't1', ano_lectivo_id: 'a1', classe_id: 'c', curso_id: null, designacao_curta: '10.ª A', curso_sigla: 'CFB', turno: 'manha', sala: '3',
  nota_minima_aprovacao: '10', minimo_negativa: '7', max_negativas: 2, classe_de_exame: false, escala_maxima: 20,
  apenas_estagio: false, avaliacao_qualitativa: false, ehDirectorTurma: u.turmasDirigidas.includes('t1'),
});

function direccaoFalsa() {
  const registo = { auditoria: [], pdf: [] };
  const consultas = {
    trimestres: async () => [{ numero: 1, publicado: true, aberto: false }, { numero: 2, publicado: false, aberto: true }, { numero: 3, publicado: false, aberto: false }],
    alunosActivos: async () => [{ matricula: 'm1', id: 'a1', nome: 'Ana', numeroProcesso: '1' }, { matricula: 'm2', id: 'a2', nome: 'Bia', numeroProcesso: '2' }],
    disciplinasDoPlano: async () => [{ id: 'mat', sigla: 'MAT', nome: 'Matemática', chave: true, professor: 'Rui', comMedia: 2 }, { id: 'fis', sigla: 'FIS', nome: 'Física', chave: false, comMedia: 1 }],
    descritivasFeitas: async () => 0,
    limiteFaltas: async () => 3,
    faltasPorAluno: async () => [{ matricula: 'm2', sigla: 'FIS', injustificadas: 3, justificadas: 1, disciplinares: 0 }],
    mts: async () => [
      { matricula_id: 'm1', disciplina_id: 'mat', trimestre: 2, mt: '8' }, { matricula_id: 'm2', disciplina_id: 'mat', trimestre: 2, mt: '12' },
      { matricula_id: 'm1', disciplina_id: 'fis', trimestre: 2, mt: '11' }, { matricula_id: 'm1', disciplina_id: 'mat', trimestre: 1, mt: '9' },
    ],
    contactos: async () => [{ id: 'a1', nome: 'Ana', encarregados: [{ nome: 'Carla', parentesco: 'Mãe', telefone: '923' }] }, { id: 'a2', nome: 'Bia', encarregados: [] }],
  };
  const deps = {
    // publicar guarda o que o observador da auditoria gravaria
    repositorio: { consultas, publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))) },
    turmas: { obterTurmaAcessivel: async (u) => turma(u) },
    camel: (x) => x,
    ligacao: 'ligacao',
    cabecalho: { contexto: async () => ({ escola: { nome: 'Escola' }, turma: '10.ª A' }) },
    pdf: { listaReuniaoPais: async (d) => { registo.pdf.push(d); return 'PDF'; } },
  };
  return { deps, registo };
}

describe('DireccaoTurma (domínio)', () => {
  it('motivos de risco e a nota com vírgula (agora no domínio, com util/extenso a reexportar)', () => {
    const regras = { notaMinimaAprovacao: 10, minimoNegativa: 7, maxNegativas: 2, classeDeExame: false };
    expect(motivosDeRisco(regras, [{ sigla: 'MAT', mt: 6.5, chave: true }], [], 3))
      .toEqual(['Nota igual ou abaixo de 7 (MAT 6,5)', 'Negativa em disciplina-chave (MAT)']);
    expect([nota(9.5), nota(12), nota(null)]).toEqual(['9,5', '12', '']);
    expect(DireccaoTurma.trimestreEmFoco([{ numero: 1, estado: 'publicado' }, { numero: 2, estado: 'aberto' }])).toBe(2);
  });
});

describe('Painel do director de turma', () => {
  it('só o director de turma (entre os professores) abre o painel', async () => {
    expect((await erro(new PainelDirectorTurma(direccaoFalsa().deps).executar(outroProf, 't1'))).codigo).toBe('PROIBIDO');
  });

  it('trimestre em foco, lançamento, faltas, risco e aproveitamento', async () => {
    const r = await new PainelDirectorTurma(direccaoFalsa().deps).executar(dt, 't1');
    expect([r.trimestre, r.estado, r.podePublicar]).toEqual([2, 'aberto', true]);
    expect(r.turma).toMatchObject({ designacao: '10.ª A – CFB – Manhã', totalAlunos: 2, avaliacao: 'numerica', notaMinimaAprovacao: 10 });
    expect(r.lancamento).toMatchObject({ alunos: 2, emFalta: 1, podePublicar: false });
    expect(r.faltas).toEqual({ porJustificar: 3, justificadas: 1, disciplinares: 0, limite: 3 });
    expect(r.emRisco).toEqual([
      { aluno: { id: 'a1', nome: 'Ana', numeroProcesso: '1' }, motivos: ['Negativa em disciplina-chave (MAT)'] },
      { aluno: { id: 'a2', nome: 'Bia', numeroProcesso: '2' }, motivos: ['3 faltas injustificadas a FIS'] },
    ]);
    expect(r.aproveitamento[0].trimestres.slice(0, 2)).toEqual([
      { numero: 1, avaliados: 1, positivas: 0, media: 9 }, { numero: 2, avaliados: 2, positivas: 1, media: 10 }]);
  });
});

describe('Contactos e lista para a reunião', () => {
  it('contactos só para o director de turma; a lista leva o parentesco e fica na auditoria', async () => {
    expect((await erro(new ContactosTurma(direccaoFalsa().deps).executar(outroProf, 't1'))).codigo).toBe('PROIBIDO');
    const { deps, registo } = direccaoFalsa();
    expect(await new ListaReuniaoPdf(deps).executar(dt, 't1')).toBe('PDF');
    expect(registo.pdf[0].linhas).toEqual([{ aluno: 'Ana', encarregado: 'Carla (Mãe)', telefone: '923' }, { aluno: 'Bia', encarregado: '', telefone: '' }]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', accao: 'exportar_lista_encarregados', entidadeId: 't1' });
  });
});
