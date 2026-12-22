import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  ListarAlunos, ObterAluno, CriarAluno, ActualizarAluno, DefinirEncarregados, CriarEncarregado, CriarProfessor, ActualizarProfessor,
  inserirEncarregadoPrincipal, encarregadoPorTelefone,
} from '../../src/aplicacao/pessoas/index.js';
import { PessoasController } from '../../src/controladores/PessoasController.js';

// Fase 3: os casos de uso das pessoas com um repositório falso (sem base de dados). As regras do aluno e do
// encarregado estão no domínio; os testes de integração continuam a provar o comportamento visto de fora.

const secretaria = { id: 'u2', perfil: 'secretaria', escolaId: 'e1', turmasDirigidas: [] };
const professor = { id: 'u3', perfil: 'professor', escolaId: 'e1', professorId: 'p1', turmasDirigidas: ['t1'] };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const FICHA = {
  id: 'a1', nome: 'Ana', numero_processo: 'ESC-0001', utilizador_id: 'ua', nome_pai: 'Pedro', turmas: ['t1'],
  encarregados: [], matriculas: [],
};

function pessoasFalsas(consultas = {}) {
  const registo = { alunos: [], actualizados: [], ligacoes: [], encarregados: [], professores: [], disciplinas: [], paginas: [], auditoria: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    pesquisarAlunos: async (e, f) => { registo.paginas.push(f); return { dados: [], pagina: 1, limite: 20, total: 0 }; },
    fichaDoAluno: async () => ({ ...FICHA }),
    aluno: async (id) => ({ id, nome: 'Ana' }),
    codigoEAlunosDaEscola: async () => ({ codigo: 'ESC', n: 41 }),
    inserirAluno: async (d) => { registo.alunos.push(d); return { id: 'a9', ...d }; },
    actualizarAluno: async (id, e, d) => { registo.actualizados.push(d); return { id, ...d }; },
    substituirEncarregadosDoAluno: async (id, l) => registo.ligacoes.push(l),
    ligarEncarregado: async (l) => registo.ligacoes.push(l),
    encarregadoPorTelefoneNormalizado: async () => null,
    pesquisarEncarregados: async () => [],
    inserirEncarregado: async (l) => { registo.encarregados.push(l); return { id: 'ee9', ...l }; },
    professores: async () => [],
    professor: async (id) => ({ id, nome: 'Lurdes', disciplinas: [] }),
    perfilDoUtilizador: async () => 'professor',
    temFichaDeProfessor: async () => false,
    inserirProfessor: async (d) => { registo.professores.push(d); return { id: 'p9', ...d }; },
    actualizarProfessor: async (id, e, d) => ({ id, ...d }),
    substituirDisciplinasDoProfessor: async (e, id, d) => registo.disciplinas.push([id, d]),
    ...consultas,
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
    },
  };
  return { deps, registo, uow };
}

describe('Alunos', () => {
  it('o professor só lista os alunos das turmas que dirige', async () => {
    const { deps, registo } = pessoasFalsas();
    expect((await erro(new ListarAlunos(deps).executar(professor, {}))).codigo).toBe('PROIBIDO');
    await new ListarAlunos(deps).executar(professor, { turma: 't1', pesquisa: 'ana' });
    expect(registo.paginas).toEqual([{ turma: 't1', pesquisa: 'ana' }]);
  });

  it('a ficha em camelCase, sem utilizador nem turmas; ao professor faltam os campos privados', async () => {
    const { deps } = pessoasFalsas();
    const s = await new ObterAluno(deps).executar(secretaria, 'a1');
    expect(s).toMatchObject({ id: 'a1', numeroProcesso: 'ESC-0001', nomePai: 'Pedro' });
    expect(s.utilizadorId).toBeUndefined();
    expect(s.turmas).toBeUndefined();
    const p = await new ObterAluno(deps).executar(professor, 'a1');
    expect(p.nome).toBe('Ana');
  });

  it('aluno de outra escola dá 404; de uma turma que o professor não dirige, 403', async () => {
    expect((await erro(new ObterAluno(pessoasFalsas({ fichaDoAluno: async () => null }).deps).executar(secretaria, 'x'))).estado).toBe(404);
    const outra = pessoasFalsas({ fichaDoAluno: async () => ({ ...FICHA, turmas: ['t9'] }) });
    expect((await erro(new ObterAluno(outra.deps).executar(professor, 'a1'))).codigo).toBe('PROIBIDO');
  });

  it('criar gera o número de processo seguinte e regista na transacção', async () => {
    const { deps, registo } = pessoasFalsas();
    await new CriarAluno(deps).executar(secretaria, { nome: 'Bia' });
    expect(registo.alunos[0]).toMatchObject({ nome: 'Bia', escola_id: 'e1', numero_processo: expect.stringMatching(/^ESC-0*42$/) });
    expect(registo.auditoria).toEqual([{ executor: 'cliente-da-transaccao', entidade: 'aluno', entidadeId: 'a9', accao: 'criar',
      antes: null, depois: null, justificacao: null }]);
  });

  it('actualizar guarda antes e depois na auditoria', async () => {
    const { deps, registo } = pessoasFalsas();
    await new ActualizarAluno(deps).executar(secretaria, 'a1', { nome: 'Ana Maria' });
    expect(registo.actualizados[0]).toMatchObject({ nome: 'Ana Maria' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'actualizar', antes: { id: 'a1' } });
  });

  it('encarregados: um principal no máximo; troca a lista', async () => {
    const { deps, registo } = pessoasFalsas();
    const dois = [{ encarregado: 'e1', principal: true }, { encarregado: 'e2', principal: true }];
    expect((await erro(new DefinirEncarregados(deps).executar(secretaria, 'a1', dois))).message).toMatch(/um encarregado principal/);
    await new DefinirEncarregados(deps).executar(secretaria, 'a1', [{ encarregado: 'e1', parentesco: 'Mãe', principal: true }]);
    expect(registo.ligacoes[0]).toEqual([{ escola_id: 'e1', aluno_id: 'a1', encarregado_id: 'e1', parentesco: 'Mãe', principal: true }]);
  });
});

describe('Encarregados', () => {
  it('o mesmo número na escola reusa o encarregado', async () => {
    const { deps, registo } = pessoasFalsas({ encarregadoPorTelefoneNormalizado: async () => ({ id: 'ee1', nome: 'Rosa', utilizador_id: null }) });
    expect(await new CriarEncarregado(deps).executar(secretaria, { nome: 'Rosa', telefone: '923 000 000' }))
      .toMatchObject({ id: 'ee1', reutilizado: true });
    expect(registo.encarregados).toEqual([]);
  });

  it('sem número não procura; o principal novo é ligado ao aluno', async () => {
    const { uow, registo } = pessoasFalsas();
    expect(await encarregadoPorTelefone(null, 'e1', '', uow)).toBeNull();
    const ee = await inserirEncarregadoPrincipal(null, secretaria, 'a1', { nome: 'Rosa' }, uow);
    expect(ee.id).toBe('ee9');
    expect(registo.ligacoes[0]).toEqual({ escola_id: 'e1', aluno_id: 'a1', encarregado_id: 'ee9', parentesco: 'Encarregado(a)', principal: true });
  });
});

describe('Professores', () => {
  it('a ficha é só para utilizadores com o perfil de professor, uma por utilizador', async () => {
    expect((await erro(new CriarProfessor(pessoasFalsas({ perfilDoUtilizador: async () => 'secretaria' }).deps).executar(secretaria, { utilizador: 'u7' }))).message)
      .toMatch(/perfil de professor/);
    expect((await erro(new CriarProfessor(pessoasFalsas({ temFichaDeProfessor: async () => true }).deps).executar(secretaria, { utilizador: 'u7' }))).estado)
      .toBe(409);
  });

  it('cria a ficha com as disciplinas; actualizar sem disciplinas não as mexe', async () => {
    const { deps, registo } = pessoasFalsas();
    await new CriarProfessor(deps).executar(secretaria, { utilizador: 'u7', numeroAgente: '123', disciplinas: ['d1', 'd1'] });
    expect(registo.professores[0]).toMatchObject({ utilizador_id: 'u7', escola_id: 'e1', numero_agente: '123' });
    expect(registo.disciplinas).toEqual([['p9', ['d1', 'd1']]]);
    await new ActualizarProfessor(deps).executar(secretaria, 'p9', { habilitacoes: 'Lic.' });
    expect(registo.disciplinas).toHaveLength(1);
  });
});

describe('PessoasController', () => {
  it('criar aluno responde 201', async () => {
    const c = new PessoasController({ casosDeUso: () => ({ criarAluno: { executar: async () => ({ id: 'a9' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.criarAluno({ bd: {}, utilizador: secretaria, dados: { body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 'a9' }]);
  });
});
