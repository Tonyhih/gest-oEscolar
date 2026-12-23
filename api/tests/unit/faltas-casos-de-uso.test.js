import { describe, it, expect } from 'vitest';
import {
  MarcarFaltas, ListarFaltas, JustificarFalta, ResumoFaltas, MarcarFaltaDisciplinar, AnularFaltaDisciplinar,
} from '../../src/aplicacao/faltas/index.js';
import { FaltasController } from '../../src/controladores/FaltasController.js';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { criarPublicador } from '../../src/aplicacao/observadores/index.js';

// Fase 3: os casos de uso das faltas com um repositório falso (sem base de dados). As regras da falta estão
// no domínio (Falta, testado à parte); os testes de integração continuam a provar o comportamento de fora.

const professor = { id: 'u3', perfil: 'professor', escolaId: 'e1', professorId: 'p1', turmasDirigidas: [] };
const dt = { ...professor, turmasDirigidas: ['t1'] };
const director = { id: 'u1', perfil: 'director', escolaId: 'e1', turmasDirigidas: [] };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const TURMA = { id: 't1', ano_lectivo_id: 'al1', apenas_estagio: false, ehDirectorTurma: false, disciplinasDoProfessor: ['d1'] };

function faltasFalsas(consultas = {}, { turma = {}, hoje = '2026-12-21' } = {}) {
  const registo = { anuladas: [], presencas: [], disciplinares: [], justificadas: [], estados: [], auditoria: [], avisos: [], filtros: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    trimestreDaData: async () => 1,
    contarMatriculasActivas: async (t, ids) => ids.length,
    matriculaActiva: async () => ({ id: 'm1', aluno_id: 'a1', nome: 'Ana' }),
    anularFaltasDosOutros: async (...a) => registo.anuladas.push(a),
    gravarFaltaPresenca: async (f) => registo.presencas.push(f.matriculaId),
    faltaNaAula: async () => null,
    gravarFaltaDisciplinar: async (f) => { registo.disciplinares.push(f); return 'f9'; },
    nomeDaDisciplina: async () => 'Matemática',
    faltaComTurma: async () => ({ id: 'f1', tipo: 'presenca', estado: 'injustificada', turma_id: 't1' }),
    falta: async () => ({ id: 'f1', tipo: 'disciplinar', estado: 'injustificada' }),
    justificarFalta: async (id, m, por) => registo.justificadas.push({ id, ...m, por }),
    mudarEstado: async (id, m) => registo.estados.push({ id, ...m }),
    faltaFormatada: async (id) => ({ id, estado: 'justificada' }),
    faltasDaAula: async () => [{ id: 'f1', matricula: 'm1' }],
    faltasDaTurma: async (t, f) => { registo.filtros.push(f); return []; },
    resumoDaTurma: async () => [{ aluno: { nome: 'Ana' }, por_disciplina: [] }],
    ...consultas,
  };
  // O publicador da aplicação, com a auditoria e o notificador dos avisos falsos: os testes vêem o que os
  // observadores fazem com os eventos de cada caso de uso (F4.2 e F4.3)
  const publicador = criarPublicador({
    registarAuditoria: async (c, autor, r) => registo.auditoria.push({ executor: c, ...r }),
    notificador: (c) => ({
      verificarFaltas: async (e, d, t, m) => registo.avisos.push(['limite', c, t, m]),
      faltaDisciplinar: async (e, f) => registo.avisos.push(['vermelha', c, f]),
    }),
  });
  const deps = {
    // A unidade de trabalho falsa passa a lista de eventos e, no fim, publica-os com o cliente da transacção
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        await eventos.publicar(publicador, { cliente: 'cliente-da-transaccao' });
        return r;
      },
    },
    ligacao: 'ligacao-do-pedido',
    turmas: {
      obterTurmaAcessivel: async () => ({ ...TURMA, ...turma }),
      exigirProfessorDaDisciplina: (u, t, d) => { if (u.perfil === 'professor' && !t.disciplinasDoProfessor.includes(d)) throw new Error('não lecciona'); },
    },
    relogio: { hoje: () => hoje },
  };
  return { deps, registo };
}

describe('Marcar faltas', () => {
  it('anula as dos outros, grava cada aluno uma vez, regista e verifica o limite na transacção', async () => {
    const { deps, registo } = faltasFalsas();
    const r = await new MarcarFaltas(deps).executar(professor, 't1', 'd1', '2026-12-10', ['m1', 'm2', 'm1']);
    expect(registo.anuladas).toEqual([['t1', 'd1', '2026-12-10', ['m1', 'm2']]]);
    expect(registo.presencas).toEqual(['m1', 'm2']);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'marcar' });
    expect(registo.avisos).toEqual([['limite', 'cliente-da-transaccao', 1, ['m1', 'm2']]]);
    expect(r).toEqual([{ id: 'f1', matricula: 'm1' }]);
  });

  it('com versão: recusa se as faltas da aula mudaram depois (409 CONFLITO_VERSAO); sem versão, grava', async () => {
    const perguntas = [];
    const alterada = { aulaAlteradaDepois: async (q) => { perguntas.push(q); return true; } };
    const { deps, registo } = faltasFalsas(alterada);
    const e = await erro(new MarcarFaltas(deps).executar(professor, 't1', 'd1', '2026-12-10', ['m1'], '2026-12-10T08:00:00.000Z'));
    expect(e.codigo).toBe('CONFLITO_VERSAO');
    expect(perguntas[0]).toEqual({ turmaId: 't1', disciplinaId: 'd1', data: '2026-12-10', versao: '2026-12-10T08:00:00.000Z' });
    expect(registo.anuladas).toEqual([]);
    const semVersao = faltasFalsas(alterada);
    await new MarcarFaltas(semVersao.deps).executar(professor, 't1', 'd1', '2026-12-10', ['m1']);
    expect(semVersao.registo.presencas).toEqual(['m1']);
  });

  it('recusa data futura, data fora dos trimestres e matrículas de outra turma', async () => {
    expect((await erro(new MarcarFaltas(faltasFalsas().deps).executar(professor, 't1', 'd1', '2027-01-10', ['m1']))).message).toMatch(/futura/);
    expect((await erro(new MarcarFaltas(faltasFalsas({ trimestreDaData: async () => null }).deps).executar(professor, 't1', 'd1', '2026-12-10', ['m1']))).message)
      .toMatch(/nenhum trimestre/);
    expect((await erro(new MarcarFaltas(faltasFalsas({ contarMatriculasActivas: async () => 0 }).deps).executar(professor, 't1', 'd1', '2026-12-10', ['m1']))).message)
      .toMatch(/não pertencem/);
  });

  it('a 13.ª classe não tem aulas', async () => {
    const { deps } = faltasFalsas({}, { turma: { apenas_estagio: true } });
    expect((await erro(new MarcarFaltas(deps).executar(professor, 't1', 'd1', '2026-12-10', []))).message).toMatch(/estágio/);
  });
});

describe('Listar, resumir e justificar', () => {
  it('o professor que não dirige a turma só vê as faltas das suas disciplinas; o director vê todas', async () => {
    const { deps, registo } = faltasFalsas();
    await new ListarFaltas(deps).executar(professor, 't1', { trimestre: 1 });
    await new ListarFaltas(deps).executar(director, 't1', {});
    expect(registo.filtros).toEqual([{ disciplinas: ['d1'], aluno: undefined, trimestre: 1 }, { disciplinas: null, aluno: undefined, trimestre: undefined }]);
  });

  it('só o director de turma vê o resumo, entre os professores', async () => {
    expect((await erro(new ResumoFaltas(faltasFalsas().deps).executar(professor, 't1', 1))).estado).toBe(403);
    const r = await new ResumoFaltas(faltasFalsas({}, { turma: { ehDirectorTurma: true } }).deps).executar(dt, 't1', 1);
    expect(r).toEqual([{ aluno: { nome: 'Ana' }, porDisciplina: [] }]);
  });

  it('o director de turma justifica; outro professor não', async () => {
    const { deps, registo } = faltasFalsas();
    expect((await erro(new JustificarFalta(deps).executar(professor, 'f1', { motivo: 'Doença' }))).codigo).toBe('PROIBIDO');
    await new JustificarFalta(deps).executar(dt, 'f1', { motivo: 'Doença' });
    expect(registo.justificadas).toEqual([{ id: 'f1', estado: 'justificada', motivo: 'Doença', por: 'u3' }]);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'justificar', justificacao: 'Doença' });
  });
});

describe('Faltas vermelhas', () => {
  it('marca a falta disciplinar, avisa o encarregado e verifica o limite', async () => {
    const { deps, registo } = faltasFalsas();
    const r = await new MarcarFaltaDisciplinar(deps).executar(professor, 't1', 'd1', { matricula: 'm1', data: '2026-12-10', ocorrencia: 'Indisciplina' });
    expect(registo.disciplinares[0]).toMatchObject({ matriculaId: 'm1', trimestre: 1, ocorrencia: 'Indisciplina' });
    expect(registo.avisos[0]).toEqual(['vermelha', 'cliente-da-transaccao',
      { id: 'f9', alunoId: 'a1', aluno: 'Ana', disciplina: 'Matemática', data: '2026-12-10', ocorrencia: 'Indisciplina' }]);
    expect(registo.avisos[1]).toEqual(['limite', 'cliente-da-transaccao', 1, ['m1']]);
    expect(registo.avisos).toHaveLength(2);
    expect(registo.auditoria).toEqual([{ executor: 'cliente-da-transaccao', entidade: 'falta', entidadeId: 'f9', accao: 'falta_disciplinar',
      depois: { data: '2026-12-10', ocorrencia: 'Indisciplina' } }]);
    expect(r.id).toBe('f9');
  });

  it('não marca segunda falta vermelha na mesma aula', async () => {
    const { deps } = faltasFalsas({ faltaNaAula: async () => ({ id: 'f2', tipo: 'disciplinar', estado: 'injustificada' }) });
    expect((await erro(new MarcarFaltaDisciplinar(deps).executar(professor, 't1', 'd1', { matricula: 'm1', data: '2026-12-10', ocorrencia: 'x' }))).codigo)
      .toBe('CONFLITO');
  });

  it('anular grava o novo estado e o motivo; uma falta de presença não se anula aqui', async () => {
    const { deps, registo } = faltasFalsas();
    expect(await new AnularFaltaDisciplinar(deps).executar(director, 'f1', { motivo: 'Engano' })).toEqual({ id: 'f1', estado: 'anulada' });
    expect(registo.estados).toEqual([{ id: 'f1', estado: 'anulada', motivo: 'Engano' }]);
    const presenca = faltasFalsas({ falta: async () => ({ id: 'f1', tipo: 'presenca', estado: 'injustificada' }) });
    expect((await erro(new AnularFaltaDisciplinar(presenca.deps).executar(director, 'f1', { motivo: 'x' }))).message).toMatch(/vermelhas activas/);
  });
});

describe('FaltasController', () => {
  it('a falta vermelha responde 201', async () => {
    const c = new FaltasController({ casosDeUso: () => ({ disciplinar: { executar: async () => ({ id: 'f9' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.disciplinar({ bd: {}, utilizador: professor, dados: { params: { id: 't1', disciplinaId: 'd1' }, body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 'f9' }]);
  });
});
