import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  PedirAcesso, ResolverPedidoAcesso, EstadoAcessosTurma, GerarCodigoAluno, GerarCodigosAlunosTurma, EntrarComCodigoAntigo,
  ContarPedidosAcesso, ProcurarPorTelefone,
} from '../../src/aplicacao/acessos/index.js';
import { AcessosController } from '../../src/controladores/AcessosController.js';

// Fase 3: os casos de uso dos acessos ao portal testam-se sem base de dados, com um repositório falso
// (injecção manual pelo construtor). Os testes de integração (acesso-encarregados, portal-aluno,
// entrada-com-codigo, codigos-reposicao…) continuam a provar que o comportamento visto de fora não mudou.

const secretaria = { id: 'u1', perfil: 'secretaria', escolaId: 'e1', turmasDirigidas: [] };
const professorDT = { id: 'u2', perfil: 'professor', escolaId: 'e1', turmasDirigidas: ['t1'] };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

/** Um repositório falso: as mesmas consultas fora e dentro da transacção, e o registo do que foi gravado. */
function acessosFalsos(consultas = {}) {
  const registo = { pedidos: [], resolvidos: [], auditoria: [], contas: [], codigosGastos: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    escola: async () => ({ nome: 'Escola Teste' }),
    pedidoRepetido: async () => false,
    inserirPedido: async (p) => registo.pedidos.push(p),
    resolverPedido: async (id, estado, por) => registo.resolvidos.push({ id, estado, por }),
    contaBloqueada: async () => ({ estado: 'activo' }),
    porPalavraPasseProvisoria: async (id, hash) => registo.contas.push({ id, hash }),
    inserirContaAluno: async () => 'conta-nova',
    ligarAlunoAConta: async () => {},
    gastarCodigosDoAluno: async (id) => registo.codigosGastos.push(id),
    ...consultas,
  };
  const deps = {
    // A unidade de trabalho falsa leva a lista de eventos (como a verdadeira) e guarda o que o observador da
    // auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(Object.assign(uow, { eventos }), eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', ...e.registoAuditoria() })));
        return r;
      },
    },
    ligacao: 'ligacao-do-pedido',
    credenciais: {
      gerarHash: async (t) => `hash:${t}`, gerarSenha: () => 'senha', gastarTempo: async () => {},
      codigoProvisorio: (t) => (/^[A-Z2-9]{4}-?[A-Z2-9]{4}$/.test(t) ? t : null),
    },
    pessoas: { normalizarTelefone: (t) => `+244${t.replace(/\D/g, '').slice(-9)}`, encarregadoPorTelefone: async () => null },
    chave: Buffer.from('chave-de-teste'),
    aleatorio: (n) => Buffer.from(Array.from({ length: n }, (_, i) => i)),
  };
  return { deps, registo };
}

describe('Pedidos de acesso', () => {
  it('pedir: um pedido por aluno com o processo, sem repetir os pendentes; a resposta é sempre a mesma', async () => {
    const { deps, registo } = acessosFalsos({
      alunosPorProcesso: async () => [{ id: 'a1', escola_id: 'e1' }, { id: 'a2', escola_id: 'e2' }],
      pedidoRepetido: async (alunoId) => alunoId === 'a2',
    });
    const r = await new PedirAcesso(deps).executar({ nome: 'Joana', numeroProcesso: ' LDA-1 ', telefone: '923 000 111' });
    expect(registo.pedidos).toEqual([{ escolaId: 'e1', alunoId: 'a1', nome: 'Joana', telefone: '+244923000111' }]);
    expect(r.mensagem).toMatch(/^Pedido recebido/);
    const { deps: semAlunos } = acessosFalsos({ alunosPorProcesso: async () => [] });
    expect(await new PedirAcesso(semAlunos).executar({ nome: 'X', numeroProcesso: 'NADA', telefone: '923000111' })).toEqual(r);
  });

  it('recusar: o pedido fica recusado, com auditoria na transacção, sem gerar credenciais', async () => {
    const { deps, registo } = acessosFalsos({ pedidoPendenteBloqueado: async () => ({ id: 'p1', encarregado: null }) });
    expect(await new ResolverPedidoAcesso(deps).executar(secretaria, 'p1', { aprovar: false })).toEqual({ estado: 'recusado', acesso: null });
    expect(registo.resolvidos).toEqual([{ id: 'p1', estado: 'recusado', por: 'u1' }]);
    expect(registo.auditoria).toEqual([{ executor: 'cliente-da-transaccao', entidade: 'pedido_acesso', entidadeId: 'p1', accao: 'recusar',
      antes: null, depois: null, justificacao: null }]);
  });

  it('aprovar sem o número na ficha é recusado; um pedido que não existe dá 404', async () => {
    const { deps } = acessosFalsos({ pedidoPendenteBloqueado: async () => ({ id: 'p1', encarregado: null }) });
    expect((await erro(new ResolverPedidoAcesso(deps).executar(secretaria, 'p1', { aprovar: true }))).message)
      .toMatch(/não está na ficha do aluno/);
    const { deps: vazio } = acessosFalsos({ pedidoPendenteBloqueado: async () => null });
    expect((await erro(new ResolverPedidoAcesso(vazio).executar(secretaria, 'p9', { aprovar: false }))).estado).toBe(404);
  });

  it('contar: delega no repositório', async () => {
    const { deps } = acessosFalsos({ contarPedidosPendentes: async (escolaId) => (escolaId === 'e1' ? 3 : 0) });
    expect(await new ContarPedidosAcesso(deps).executar('e1')).toBe(3);
  });
});

describe('Acessos da turma e dos alunos', () => {
  it('estado da turma: conta activos, com código, sem acesso e sem encarregado', async () => {
    const { deps } = acessosFalsos({
      turma: async () => ({ id: 't1', designacao: '7.ª A' }),
      encarregadosDaTurma: async () => [
        { aluno_id: 'a1', estado: 'activo' }, { aluno_id: 'a2', estado: 'codigo' },
        { aluno_id: 'a3', estado: 'sem_acesso' }, { aluno_id: 'a4', estado: null },
      ],
    });
    const r = await new EstadoAcessosTurma(deps).executar(secretaria, 't1');
    expect(r.totais).toEqual({ activo: 1, codigo: 1, semAcesso: 1, semEncarregado: 1 });
    expect(r.alunos[0]).toEqual({ alunoId: 'a1', estado: 'activo' });
  });

  it('o professor só trata dos acessos da turma que dirige', async () => {
    const { deps } = acessosFalsos({ turma: async (id) => ({ id, designacao: '8.ª B' }) });
    expect((await erro(new EstadoAcessosTurma(deps).executar(professorDT, 't2'))).estado).toBe(403);
  });

  it('código do aluno: a conta fica com o código como palavra-passe provisória; o director de turma não repõe a de quem já entrou', async () => {
    const aluno = { id: 'a1', nome: 'Graça', numero_processo: 'LDA-1', turma_id: 't1', turma: '7.ª A', utilizador_id: 'c1',
      conta_estado: 'activo', conta_provisoria: true };
    const { deps, registo } = acessosFalsos({ alunoComConta: async () => aluno });
    const r = await new GerarCodigoAluno(deps).executar(professorDT, 'a1');
    expect(r.codigo).toBe('ABCD-EFGH');
    expect(r.aluno).toMatchObject({ id: 'a1', numeroProcesso: 'LDA-1', contaActiva: true });
    expect(r.escola).toEqual({ nome: 'Escola Teste' });
    expect(registo.contas).toEqual([{ id: 'c1', hash: 'hash:ABCD-EFGH' }]);
    expect(registo.codigosGastos).toEqual(['a1']);
    expect(registo.auditoria[0]).toMatchObject({ entidade: 'aluno', entidadeId: 'a1', accao: 'codigo_acesso_portal' });

    const { deps: jaEntrou } = acessosFalsos({ alunoComConta: async () => ({ ...aluno, conta_provisoria: false }) });
    expect((await erro(new GerarCodigoAluno(jaEntrou).executar(professorDT, 'a1'))).message).toMatch(/^O aluno já entrou no portal/);
    // A secretaria pode repor
    expect((await new GerarCodigoAluno(jaEntrou).executar(secretaria, 'a1')).codigo).toBe('ABCD-EFGH');
  });

  it('códigos da turma: só para quem ainda não entrou e não tem a conta desactivada', async () => {
    const { deps } = acessosFalsos({
      turma: async (id) => ({ id, designacao: '7.ª A' }),
      alunosDaTurmaComConta: async () => [
        { id: 'a1', nome: 'A', utilizador_id: null },
        { id: 'a2', nome: 'B', utilizador_id: 'c2', conta_estado: 'activo', conta_provisoria: false },
        { id: 'a3', nome: 'C', utilizador_id: 'c3', conta_estado: 'inactivo', conta_provisoria: true },
      ],
    });
    const r = await new GerarCodigosAlunosTurma(deps).executar(secretaria, 't1');
    expect(r.folhas.map((f) => f.aluno.id)).toEqual(['a1']);
    expect(r.jaActivos).toBe(1);
    expect(r.turma).toBe('7.ª A');
  });
});

describe('Entrada com código antigo e procura por telefone', () => {
  it('uma palavra-passe que não tem o formato de código não procura nada', async () => {
    let procurou = false;
    const { deps } = acessosFalsos({ codigoAntigo: async () => { procurou = true; return null; } });
    expect(await new EntrarComCodigoAntigo(deps).executar('923000111', 'palavra-passe-normal', 'encarregado')).toBeNull();
    expect(procurou).toBe(false);
  });

  it('procurar por telefone: sem encarregado, nada; com ele, os alunos das fichas com esse número', async () => {
    const { deps } = acessosFalsos({ alunosDoTelefone: async () => [{ id: 'a1', nome: 'Graça', parentesco: 'Mãe' }] });
    expect(await new ProcurarPorTelefone(deps).executar(secretaria, { telefone: '923000111' })).toEqual({ encarregado: null });
    deps.pessoas.encarregadoPorTelefone = async () => ({ id: 'e9', nome: 'Joana', telefone: '923000111', telefone_normalizado: '+244923000111', utilizador_id: null });
    expect(await new ProcurarPorTelefone(deps).executar(secretaria, { telefone: '923000111' })).toEqual({
      encarregado: { id: 'e9', nome: 'Joana', telefone: '923000111', acessoPortal: false, alunos: [{ id: 'a1', nome: 'Graça', parentesco: 'Mãe' }] },
    });
  });
});

describe('AcessosController', () => {
  it('passa a chave do pedido e a configuração aos casos de uso e responde com o estado de antes', async () => {
    const chamadas = [];
    const casosDeUso = (bd, opcoes) => {
      chamadas.push({ bd, opcoes });
      return { codigoAluno: { executar: async (u, id) => ({ u: u.id, id }) }, pedir: { executar: async () => ({ ok: true }) } };
    };
    const ctrl = new AcessosController({ config: { jwt: 'x' }, casosDeUso });
    const res = { estado: null, corpo: null, status(s) { this.estado = s; return this; }, json(c) { this.corpo = c; return this; } };
    await ctrl.codigoAluno({ bd: 'bd', chaveCodigos: 'k', utilizador: secretaria, dados: { params: { id: 'a1' } } }, res);
    expect([res.estado, res.corpo]).toEqual([201, { u: 'u1', id: 'a1' }]);
    expect(chamadas[0]).toEqual({ bd: 'bd', opcoes: { chave: 'k', config: { jwt: 'x' } } });
    await ctrl.pedir({ bd: 'bd', chaveCodigos: 'k', dados: { body: {} } }, res);
    expect(res.estado).toBe(202);
  });
});
