import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  Sessoes, Entrar, AlterarPalavraPasse, TerminarSessao, RenovarSessao,
} from '../../src/aplicacao/autenticacao/index.js';
import { Entrada, SESSAO_MAXIMA_S } from '../../src/dominio/autenticacao/index.js';
import { EmissorDeTokens } from '../../src/infra/seguranca/tokens.js';
import { AutenticacaoController } from '../../src/controladores/AutenticacaoController.js';

// Fase 3: os casos de uso da autenticação com um repositório, um bcrypt e um JWT falsos (sem base de dados).
// Os testes de integração (autenticacao, sessoes, tentativas…) continuam a provar o comportamento visto de fora.

const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const telefone = { normalizar: (t) => t.replace(/\D/g, ''), valido: (t) => /^9\d{8}$/.test(t.replace(/\D/g, '')) };

function tokensFalsos() {
  const assinados = [];
  return {
    assinados,
    assinar: (d) => { assinados.push(d); return `t${assinados.length}`; },
    // O primeiro token (sem exp) expira em 30 dias; o segundo, no limite pedido
    expiracao: () => 10_000 + 30 * 86400,
    verificar: () => ({ id: 'u1' }),
  };
}

function autenticacaoFalsa(contas = [], extra = {}) {
  const registo = { auditoria: [], gravados: [], entradas: [], terminadas: [], todas: [], limpas: 0, falhas: 0 };
  const tokens = tokensFalsos();
  const utilizadores = {
    u1: { id: 'u1', nome: 'Ana', perfil: 'professor', escola: { id: 'e1', nome: 'Escola' }, sessaoVersao: 3 },
    u2: { id: 'u2', nome: 'Rui', perfil: 'aluno', escola: null, sessaoVersao: 0 },
  };
  const uow = {
    cliente: 'cliente-da-transaccao',
    contasPorEmail: async () => contas,
    contasPorNomeUtilizador: async () => [],
    contasPorTelefone: async (t) => contas.filter((c) => c.telefone === t),
    encarregadosPorUtilizadorGerado: async () => [],
    alunosPorProcesso: async (p) => contas.filter((c) => c.processo === p),
    utilizador: async (id) => utilizadores[id],
    hashDaPalavraPasse: async () => 'hash:certa',
    gravarPalavraPasse: async (id, h) => registo.gravados.push([id, h]),
    marcarPrimeiraEntrada: async (id) => registo.entradas.push(id),
    terminarSessao: async (...a) => registo.terminadas.push(a),
    limparSessoesExpiradas: async () => { registo.limpas += 1; },
    terminarTodasAsSessoes: async (id) => registo.todas.push(id),
    ...extra,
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
    ligacao: 'ligacao-do-pedido',
    credenciais: {
      comparar: async (t, h) => h === `hash:${t}`,
      gerarHash: async (t) => `hash:${t}`,
      gastarTempo: async () => { registo.gastou = true; },
      codigoProvisorio: (t) => (/^[a-z0-9]{4}-?[a-z0-9]{4}$/i.test(t) ? `${t.replace('-', '').slice(0, 4)}-${t.replace('-', '').slice(4)}`.toUpperCase() : null),
      senhaGerada: (t) => (t.trim() !== t ? t.trim() : null),
    },
    sessoes: new Sessoes({ tokens, relogio: { agoraEmSegundos: () => 10_000 } }),
    tentativas: {
      chaveEntrada: (tipo, v) => `${tipo}:${v}`,
      comBloqueio: async (bd, chave, fn) => { registo.chave = chave; try { return await fn(); } catch (e) { registo.falhas += 1; throw e; } },
    },
    telefone,
  };
  return { deps, registo, tokens };
}

describe('Entrada (domínio)', () => {
  it('lê a forma do identificador e diz a opção certa', () => {
    expect(['a@b.ao', '4827', '923 456 789', 'LDA-101-0008-01', '12345'].map((i, n) =>
      Entrada.forma(i, [undefined, undefined, undefined, 'encarregado', 'aluno'][n], telefone.valido)))
      .toEqual(['email', 'utilizador', 'telefone', 'utilizador', 'processo']);
    // 4 algarismos pela opção do aluno é um n.º de processo, não o utilizador da equipa
    expect(Entrada.forma('4827', 'aluno', telefone.valido)).toBe('processo');
    expect(Entrada.perfilErrado('aluno', 'professor')).toMatch(/«Professor»/);
    expect(Entrada.perfilErrado('plataforma', 'admin_plataforma')).toBeNull();
    // A administração da plataforma só é procurada pela sua opção, e essa opção só a procura a ela
    expect(['director', undefined, 'plataforma'].map((o) => Entrada.contaDaOpcao(o, 'admin_plataforma'))).toEqual([false, false, true]);
    expect(['director', undefined, 'plataforma'].map((o) => Entrada.contaDaOpcao(o, 'director'))).toEqual([true, true, false]);
    expect(Entrada.limiteDaSessao(0, SESSAO_MAXIMA_S)).toBeNull();
  });
});

describe('Sessões', () => {
  it('o token não passa os 7 dias desde a entrada, e uma sessão mais antiga já não renova', () => {
    const { deps, tokens } = autenticacaoFalsa();
    const r = deps.sessoes.iniciar({ id: 'u1', perfil: 'professor', sessaoVersao: 3 });
    expect(r.token).toBe('t2');
    expect(tokens.assinados).toEqual([
      { id: 'u1', versao: 3, desde: 10_000 }, { id: 'u1', versao: 3, desde: 10_000, exp: 10_000 + SESSAO_MAXIMA_S }]);
    expect(r.utilizador).toMatchObject({ id: 'u1', perfil: 'professor', permissoes: expect.any(Array) });
    expect(() => deps.sessoes.iniciar({ id: 'u1', perfil: 'professor' }, { desde: 10_000 - SESSAO_MAXIMA_S })).toThrow(/expirou/);
  });

  it('um token inválido dá 401 «Sessão inválida ou expirada.»', () => {
    const s = new Sessoes({ tokens: new EmissorDeTokens({ jwt: { segredo: 'a'.repeat(40), expira: '1h' } }), relogio: { agoraEmSegundos: () => Math.floor(Date.now() / 1000) } });
    const { token } = s.iniciar({ id: 'u1', perfil: 'professor', sessaoVersao: 2 });
    expect(s.verificar(token)).toMatchObject({ id: 'u1', versao: 2, jti: expect.any(String) });
    const e = (() => { try { s.verificar(`${token}x`); } catch (x) { return x; } })();
    expect([e.estado, e.message]).toEqual([401, 'Sessão inválida ou expirada.']);
  });
});

describe('Entrar', () => {
  const conta = { id: 'u2', palavra_passe_hash: 'hash:QBM4-WFQZ', estado: 'activo', trocar_palavra_passe: true, processo: '12345' };

  it('o aluno entra com o código provisório em minúsculas e sem hífen', async () => {
    const { deps, registo } = autenticacaoFalsa([conta]);
    const r = await new Entrar(deps).executar({ email: ' 12345 ', palavraPasse: 'qbm4wfqz', perfil: 'aluno' });
    expect(r.utilizador).toMatchObject({ id: 'u2', perfil: 'aluno' });
    expect(registo.chave).toBe('processo:12345');
  });

  it('a primeira entrada com a palavra-passe da escola não obriga a trocá-la: marca a conta e audita, só uma vez', async () => {
    const aluno = { id: 'u2', nome: 'Rui', perfil: 'aluno', escola: null, sessaoVersao: 0 };
    const primeira = autenticacaoFalsa([conta], { utilizador: async () => ({ ...aluno, trocarPalavraPasse: true }) });
    const r = await new Entrar(primeira.deps).executar({ email: '12345', palavraPasse: 'QBM4-WFQZ', perfil: 'aluno' });
    expect(r.utilizador).toMatchObject({ trocarPalavraPasse: false, senhaGerida: false });
    expect(primeira.registo.entradas).toEqual(['u2']);
    expect(primeira.registo.auditoria).toMatchObject([{ entidade: 'utilizador', entidadeId: 'u2', accao: 'primeira_entrada' }]);
    const segunda = autenticacaoFalsa([{ ...conta, trocar_palavra_passe: false, senha_gerida: true }], { utilizador: async () => ({ ...aluno, senhaGerida: true }) });
    await new Entrar(segunda.deps).executar({ email: '12345', palavraPasse: 'qbm4wfqz', perfil: 'aluno' });
    expect([segunda.registo.entradas, segunda.registo.auditoria]).toEqual([[], []]);
  });

  it('conta inexistente gasta o mesmo tempo e dá a mensagem da forma escrita; a falha conta para o bloqueio', async () => {
    const { deps, registo } = autenticacaoFalsa([]);
    const e = await erro(new Entrar(deps).executar({ email: 'x@y.ao', palavraPasse: 'abc' }));
    expect([e.estado, e.message, registo.gastou, registo.falhas]).toEqual([401, 'Email ou palavra-passe incorrectos.', true, 1]);
  });

  it('a equipa entra também com o email; com a palavra-passe errada, a mensagem do email', async () => {
    const professora = { id: 'u1', perfil: 'professor', palavra_passe_hash: 'hash:Certa123', estado: 'activo' };
    const { deps } = autenticacaoFalsa([professora], { utilizador: async () => ({ id: 'u1', perfil: 'professor', nomeUtilizador: '4827' }) });
    await new Entrar(deps).executar({ email: 'ana@escola.ao', palavraPasse: 'Certa123', perfil: 'professor' });
    const e = await erro(new Entrar(deps).executar({ email: 'ana@escola.ao', palavraPasse: 'Errada1' }));
    expect([e.estado, e.message]).toEqual([401, 'Email ou palavra-passe incorrectos.']);
    expect(Entrada.daEquipa('director') && !Entrada.daEquipa('admin_plataforma') && !Entrada.daEquipa('encarregado')).toBe(true);
  });

  it('o mesmo telemóvel na equipa e num encarregado: a opção escolhida vem primeiro e a palavra-passe decide', async () => {
    const mesma = 'hash:Igual#2026';
    const contas = [
      { id: 'enc', perfil: 'encarregado', telefone: '923456789', palavra_passe_hash: mesma, estado: 'activo' },
      { id: 'prof', perfil: 'professor', telefone: '923456789', palavra_passe_hash: mesma, estado: 'activo' },
    ];
    const { deps } = autenticacaoFalsa(contas, { utilizador: async (id) => ({ id, perfil: id === 'enc' ? 'encarregado' : 'professor' }) });
    expect((await new Entrar(deps).executar({ email: '923 456 789', palavraPasse: 'Igual#2026', perfil: 'professor' })).utilizador.id).toBe('prof');
    expect((await new Entrar(deps).executar({ email: '923 456 789', palavraPasse: 'Igual#2026', perfil: 'encarregado' })).utilizador.id).toBe('enc');
    expect(Entrada.porOpcao('inventado', contas)).toBe(contas);
  });

  it('escola inactiva não entra; perfil errado só se diz com a palavra-passe certa', async () => {
    const inactiva = autenticacaoFalsa([{ ...conta, escola_estado: 'suspensa' }]);
    expect((await erro(new Entrar(inactiva.deps).executar({ email: '12345', palavraPasse: 'QBM4-WFQZ', perfil: 'aluno' }))).estado).toBe(401);
    const { deps } = autenticacaoFalsa([{ ...conta, id: 'u1', palavra_passe_hash: 'hash:Certa123', processo: '12345' }]);
    const e = await erro(new Entrar(deps).executar({ email: '12345', palavraPasse: 'Certa123', perfil: 'aluno' }));
    expect([e.estado, e.codigo]).toEqual([403, 'PERFIL_DIFERENTE']);
  });
});

describe('Palavra-passe e sair', () => {
  it('alterar: também com a palavra-passe gerada pelo sistema, mas não com a actual errada; grava, audita e dá token novo', async () => {
    const { deps, registo } = autenticacaoFalsa();
    const u = { id: 'u1', perfil: 'professor' };
    expect((await erro(new AlterarPalavraPasse(deps).executar(u, { actual: 'errada', nova: 'Nova12345' }))).message).toMatch(/incorrecta/);
    expect((await erro(new AlterarPalavraPasse(deps).executar(u, { actual: 'certa', nova: 'certa' }))).message).toMatch(/diferente/);
    const r = await new AlterarPalavraPasse(deps).executar(u, { actual: 'certa', nova: 'Nova12345' });
    expect(registo.gravados).toEqual([['u1', 'hash:Nova12345']]);
    expect(registo.auditoria).toEqual([{ executor: 'cliente-da-transaccao', entidade: 'utilizador', entidadeId: 'u1', accao: 'alterar_palavra_passe', antes: null, depois: null, justificacao: null }]);
    expect(r.token).toBeTruthy();
    const gerada = autenticacaoFalsa([], { hashDaPalavraPasse: async () => 'hash:QBM4-WFQZ' });
    await new AlterarPalavraPasse(gerada.deps).executar({ ...u, senhaGerida: true }, { actual: 'qbm4wfqz', nova: 'Nova12345' });
    expect(gerada.registo.gravados).toEqual([['u1', 'hash:Nova12345']]);
  });

  it('sair com jti termina só este token; sem jti, todas as sessões da conta', async () => {
    const { deps, registo } = autenticacaoFalsa();
    await new TerminarSessao(deps).executar({ id: 'u1' }, { jti: 'j1', expira: 99 });
    await new TerminarSessao(deps).executar({ id: 'u1' }, { jti: null });
    expect([registo.terminadas, registo.limpas, registo.todas]).toEqual([[['j1', 'u1', 99]], 1, ['u1']]);
  });

  it('renovar mantém o início da sessão', async () => {
    const { deps, tokens } = autenticacaoFalsa();
    await new RenovarSessao(deps).executar({ id: 'u1', perfil: 'professor' }, { desde: 9_000 });
    expect(tokens.assinados[0].desde).toBe(9_000);
  });
});

describe('AutenticacaoController', () => {
  it('com o código antigo, cria a conta pelos acessos e inicia a sessão dela', async () => {
    const recusa = Object.assign(new Error('x'), { estado: 401 });
    const c = new AutenticacaoController({}, {
      casosDeUso: () => ({
        entrar: { executar: async () => { throw recusa; } },
        iniciarSessaoDaConta: { executar: async (id) => ({ token: 't', id }) },
      }),
      acessos: () => ({ entrarComCodigoAntigo: { executar: async () => 'novo' } }),
    });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.entrar({ bd: {}, chaveCodigos: 'k', dados: { body: { email: 'a', palavraPasse: 'b', perfil: 'aluno' } } }, res);
    expect([res.s, res.x]).toEqual([200, { token: 't', id: 'novo' }]);
  });
});
