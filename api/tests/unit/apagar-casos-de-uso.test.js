import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { ApagarTurma, ApagarConta, ApagarAno, ApagarPlano, ApagarRubrica } from '../../src/aplicacao/apagar/index.js';
import { RegistoEmUso } from '../../src/repositorios/RepositorioApagar.js';
import { Eliminacao } from '../../src/dominio/apagar/index.js';

// Fase 3: os casos de uso de apagar com um repositório falso (sem base de dados). O teste de integração
// apagar.test.js continua a provar as mensagens e os 204/409 vistos de fora.

const director = { id: 'd1', perfil: 'director', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function apagarFalso(dados = {}, { emUso } = {}) {
  const registo = { apagados: [], auditoria: [], coordenacao: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    turma: async () => dados.turma, alunosDaTurma: async () => dados.alunos ?? 0,
    apagarTurma: async (id) => registo.apagados.push(['turma', id]),
    utilizador: async () => dados.alvo, professorDaConta: async () => dados.prof,
    turmasDoProfessor: async () => dados.turmasProf ?? 0, turmasDirigidas: async () => { registo.contouDirigidas = true; return dados.dirige ?? 0; },
    apagarConta: async (id, prof) => registo.apagados.push(['conta', id, prof]),
    ano: async () => dados.ano, turmasDoAno: async () => { registo.contouTurmasDoAno = true; return dados.turmasAno ?? 0; },
    apagarAno: async (id) => registo.apagados.push(['ano', id]),
    plano: async () => dados.plano, turmasDoPlano: async () => 0,
    disciplinasDoPlano: async () => [{ disciplina_id: 'x', carga_horaria_semanal: 4 }],
    apagarPlano: async (id) => registo.apagados.push(['plano', id]),
    rubrica: async () => dados.rubrica, cobrancasDaRubrica: async () => 0,
    apagarRubrica: async () => { if (emUso) throw new RegistoEmUso(emUso); },
  };
  const deps = {
    // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', ...e.registoAuditoria() })));
        return r;
      },
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))),
    },
    coordenacao: { verificar: async (u, cursoId) => registo.coordenacao.push(cursoId) },
    camel: (x) => x,
  };
  return { deps, registo };
}

describe('Eliminacao (domínio)', () => {
  it('diz porquê e o que fazer quando o registo está em uso', () => {
    expect(Eliminacao.emUso('«Propina»', 'pagamentos', 'Desactive-a.').message)
      .toBe('Não é possível apagar «Propina»: já tem pagamentos. Desactive-a.');
    expect(Eliminacao.emUso('a turma X', 'outra', '').message).toBe('Não é possível apagar a turma X: já tem outros registos associados.');
  });
});

describe('Apagar', () => {
  it('turma: com alunos não; sem alunos apaga e fica na auditoria', async () => {
    const com = apagarFalso({ turma: { id: 't1', nome: '10.ª A' }, alunos: 2 });
    expect((await erro(new ApagarTurma(com.deps).executar(director, 't1'))).message).toMatch(/tem 2 alunos matriculados/);
    const { deps, registo } = apagarFalso({ turma: { id: 't1', nome: '10.ª A' } });
    await new ApagarTurma(deps).executar(director, 't1');
    expect(registo.apagados).toEqual([['turma', 't1']]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', entidade: 'turma', accao: 'apagar', antes: { nome: '10.ª A' } });
    expect((await erro(new ApagarTurma(apagarFalso().deps).executar(director, 'tx'))).codigo).toBe('NAO_ENCONTRADO');
  });

  it('conta: nem a própria, nem a do director, nem de quem dá aulas', async () => {
    expect((await erro(new ApagarConta(apagarFalso().deps).executar(director, 'd1'))).message).toMatch(/própria conta/);
    expect((await erro(new ApagarConta(apagarFalso({ alvo: { id: 'd2', perfil: 'director' } }).deps).executar(director, 'd2'))).codigo).toBe('PROIBIDO');
    expect((await erro(new ApagarConta(apagarFalso({ alvo: { id: 'a', perfil: 'aluno' } }).deps).executar(director, 'a'))).codigo).toBe('NAO_ENCONTRADO');
    const dando = apagarFalso({ alvo: { id: 'p', nome: 'Rui', perfil: 'professor' }, prof: { id: 'pr' }, turmasProf: 1 });
    expect((await erro(new ApagarConta(dando.deps).executar(director, 'p'))).message).toMatch(/dá aulas em 1 turma\./);
    expect(dando.registo.contouDirigidas).toBeUndefined();
    const { deps, registo } = apagarFalso({ alvo: { id: 'p', nome: 'Rui', perfil: 'professor', nome_utilizador: 'PJ1' }, prof: { id: 'pr' } });
    await new ApagarConta(deps).executar(director, 'p');
    expect(registo.apagados).toEqual([['conta', 'p', 'pr']]);
    expect(registo.auditoria[0].antes).toEqual({ nome: 'Rui', perfil: 'professor', email: undefined, nomeUtilizador: 'PJ1' });
  });

  it('ano activo não se apaga (nem se contam as turmas)', async () => {
    const { deps, registo } = apagarFalso({ ano: { id: 'a1', designacao: '2026/2027', activo: true } });
    expect((await erro(new ApagarAno(deps).executar(director, 'a1'))).message).toMatch(/está activo/);
    expect(registo.contouTurmasDoAno).toBeUndefined();
  });

  it('plano: verifica a coordenação e guarda as disciplinas no «antes»', async () => {
    const { deps, registo } = apagarFalso({ plano: { id: 'p1', classe_id: 'c', curso_id: 'cu', classe_nome: '10.ª Classe', curso_sigla: 'CFB' } });
    await new ApagarPlano(deps).executar(director, 'p1');
    expect(registo.coordenacao).toEqual(['cu']);
    expect(registo.auditoria[0].antes.disciplinas).toEqual([{ disciplina_id: 'x', carga_horaria_semanal: 4 }]);
  });

  it('rubrica em uso noutra tabela dá 409 com o motivo e a sugestão', async () => {
    const { deps } = apagarFalso({ rubrica: { id: 'r1', nome: 'Propina' } }, { emUso: 'pagamentos' });
    const e = await erro(new ApagarRubrica(deps).executar(director, 'r1'));
    expect([e.codigo, e.message]).toEqual(['CONFLITO', 'Não é possível apagar «Propina»: já tem pagamentos. Desactive-a em vez de a apagar.']);
  });
});
