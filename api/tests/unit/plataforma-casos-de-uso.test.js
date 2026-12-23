import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  CriarEscola, MudarEstadoEscola, CriarDirector, EquipaDaEscola, MudarDirector, RedefinirPalavraPasseDirector, NotaPedidoPalavraPasse,
  ObterPedidoAssinado,
} from '../../src/aplicacao/plataforma/index.js';
import { Direccao } from '../../src/dominio/plataforma/index.js';
import { PlataformaController } from '../../src/controladores/PlataformaController.js';

// Fase 3: os casos de uso do administrador da plataforma com um repositório falso (sem base de dados). Os
// testes de integração (plataforma, mudar-director, acesso-restrito…) continuam a provar o comportamento.

const admin = { id: 'ux', perfil: 'admin_plataforma', escolaId: null };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const DIRECTOR = { id: 'd1', nome: 'Dir', email: 'dir@x.ao', perfil: 'director', estado: 'activo', nome_utilizador: 'PJ1', palavra_passe_hash: 'h' };
const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 teste').toString('base64')}`;

function plataformaFalsa(consultas = {}, extra = {}) {
  const registo = { siglas: [], inseridos: [], promovidos: [], desactivados: [], perfis: [], fichas: [], redefinidos: [], pedidos: [], limpas: [], auditoria: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    inserirEscola: async (d) => ({ id: 'e9', ...d }),
    proximoNumeroEscola: async (sigla) => { registo.siglas.push(sigla); return 4; },
    escola: async (id) => (id === 'e0' ? null : { id, nome: 'Escola' }),
    mudarEstadoEscola: async (id, estado) => (id === 'e0' ? null : { id, estado }),
    directoresActivos: async () => [{ ...DIRECTOR }],
    inserirUtilizador: async (l) => { registo.inseridos.push(l); return { id: 'n1', ...l }; },
    pessoasActivas: async () => [{ id: 'd1', nome: 'Dir', perfil: 'director', nome_utilizador: 'PJ1' }, { id: 's1', nome: 'Sec', perfil: 'secretaria', nome_utilizador: null }],
    pessoaActivaDaEquipa: async (id) => (id === 's1' ? { id: 's1', nome: 'Sec', perfil: 'secretaria' } : null),
    promoverADirector: async (id, hash) => { registo.promovidos.push([id, hash]); return { id, nome: 'Sec', perfil: 'director', estado: 'activo', email: null }; },
    desactivar: async (id) => registo.desactivados.push(id),
    mudarPerfil: async (id, p) => registo.perfis.push([id, p]),
    garantirFichaDeProfessor: async (e, id) => registo.fichas.push(id),
    pedidoAssinadoObrigatorio: async () => false,
    guardarPedidoAssinado: async (p) => { registo.pedidos.push(p); return { id: 'pd1', anexado_em: '2026-12-21T10:00:00Z' }; },
    redefinirPalavraPasse: async (id, hash) => { registo.redefinidos.push([id, hash]); return { ...DIRECTOR, palavra_passe_hash: hash }; },
    pedidoAssinado: async () => ({ tipo: 'application/pdf', b64: Buffer.from('abc').toString('base64'), anexado_em: '2026-12-21T10:00:00Z' }),
    ...consultas,
  };
  const deps = {
    // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', u: e.autor, ...e.registoAuditoria() })));
        return r;
      },
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', u: e.autor, ...e.registoAuditoria() }))),
    },
    ligacao: 'ligacao-do-pedido',
    credenciais: { gerarHash: async (t) => `hash:${t}`, gerarPalavraPasseProvisoria: () => 'Prov123' },
    tentativas: { chaveEntrada: (t, v) => `${t}:${v}`, limparFalhas: async (c, ch) => registo.limpas.push(ch) },
    cabecalho: { dadosEscola: async () => ({ nome: 'Escola' }) },
    pdf: { pedidoPalavraPasseDirector: async (d) => d },
    relogio: { hoje: () => '2026-12-21' },
    ...extra,
  };
  return { deps, registo };
}

describe('Direcção (domínio)', () => {
  it('escolhe o director a redefinir: o indicado, ou o único', () => {
    expect(Direccao.alvoDaRedefinicao([{ id: 'a' }], undefined)).toEqual({ id: 'a' });
    expect(() => Direccao.alvoDaRedefinicao([], undefined)).toThrow(/não tem director activo/);
    expect(() => Direccao.alvoDaRedefinicao([{ id: 'a' }, { id: 'b' }], undefined)).toThrow(/mais de um director/);
    expect(() => Direccao.alvoDaRedefinicao([{ id: 'a' }], 'z')).toThrow(/não é a directora/);
  });
});

describe('Escolas', () => {
  it('cria a escola com o código da província e regista', async () => {
    const { deps, registo } = plataformaFalsa();
    // O código não vem do pedido: é a sigla da província e o número seguinte que o repositório reservou
    expect(await new CriarEscola(deps).executar(admin, { nome: 'Nova', provincia: 'Huíla', codigo: 'X-9' }))
      .toMatchObject({ id: 'e9', nome: 'Nova', codigo: 'HLA-04' });
    expect(registo.siglas).toEqual(['HLA']);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'criar' });
  });

  it('escola que não existe dá 404', async () => {
    expect((await erro(new MudarEstadoEscola(plataformaFalsa().deps).executar(admin, 'e0', { estado: 'inactiva' }))).estado).toBe(404);
  });
});

describe('Director', () => {
  it('não cria um segundo director activo', async () => {
    expect((await erro(new CriarDirector(plataformaFalsa().deps).executar(admin, 'e1', { nome: 'X', email: 'x@x' }))).codigo).toBe('CONFLITO');
  });

  it('cria o director com palavra-passe provisória, sem o hash na resposta', async () => {
    const { deps, registo } = plataformaFalsa({ directoresActivos: async () => [] });
    const r = await new CriarDirector(deps).executar(admin, 'e1', { nome: 'X', email: 'x@x' });
    expect(r.palavraPasseProvisoria).toBe('Prov123');
    expect(r.utilizador).not.toHaveProperty('palavra_passe_hash');
    expect(registo.inseridos[0]).toMatchObject({ escola_id: 'e1', perfil: 'director', palavra_passe_hash: 'hash:Prov123', trocar_palavra_passe: true });
  });

  it('equipa separa directores e equipa', async () => {
    const r = await new EquipaDaEscola(plataformaFalsa().deps).executar('e1');
    expect(r).toEqual({ escola: { id: 'e1', nome: 'Escola' }, directores: [{ id: 'd1', nome: 'Dir', perfil: 'director', nomeUtilizador: 'PJ1' }],
      equipa: [{ id: 's1', nome: 'Sec', perfil: 'secretaria', nomeUtilizador: null }] });
  });

  it('mudar: promove a secretaria, o anterior fica professor com ficha, e regista na auditoria da escola', async () => {
    const { deps, registo } = plataformaFalsa();
    const r = await new MudarDirector(deps).executar(admin, 'e1', { novo: { utilizadorId: 's1' }, anterior: 'professor' });
    expect(registo.promovidos).toEqual([['s1', 'hash:Prov123']]);
    expect(registo.perfis).toEqual([['d1', 'professor']]);
    expect(registo.fichas).toEqual(['d1']);
    expect(registo.auditoria[0]).toMatchObject({ u: { id: 'ux', escolaId: 'e1' }, accao: 'mudar_director',
      depois: { director: { id: 's1', funcaoAnterior: 'secretaria' }, anteriorFica: 'professor' } });
    expect(r.anteriores).toEqual([{ id: 'd1', nome: 'Dir', ficou: 'professor' }]);
  });

  it('mudar: o director actual não pode ser o novo; fora da equipa é recusado', async () => {
    const { deps, registo } = plataformaFalsa();
    expect((await erro(new MudarDirector(deps).executar(admin, 'e1', { novo: { utilizadorId: 'd1' }, anterior: 'desactivar' }))).message).toMatch(/já é a directora/);
    expect((await erro(new MudarDirector(deps).executar(admin, 'e1', { novo: { utilizadorId: 'zz' }, anterior: 'desactivar' }))).message).toMatch(/pessoa activa da equipa/);
    expect(registo.desactivados).toEqual([]);
  });
});

describe('Palavra-passe do director', () => {
  it('com o pedido obrigatório e sem anexo, recusa', async () => {
    const { deps } = plataformaFalsa({ pedidoAssinadoObrigatorio: async () => true });
    expect((await erro(new RedefinirPalavraPasseDirector(deps).executar(admin, 'e1', {}))).message).toMatch(/obrigatório/);
  });

  it('guarda o pedido, redefine, desbloqueia a entrada e regista na escola', async () => {
    const { deps, registo } = plataformaFalsa();
    const r = await new RedefinirPalavraPasseDirector(deps).executar(admin, 'e1', { pedido: { ficheiro: PDF, nome: 'pedido.pdf' } });
    expect(registo.pedidos[0]).toMatchObject({ escolaId: 'e1', directorId: 'd1', tipo: 'application/pdf', nome: 'pedido.pdf', anexadoPor: 'ux' });
    expect(registo.redefinidos).toEqual([['d1', 'hash:Prov123']]);
    expect(registo.limpas).toEqual([['email:dir@x.ao', 'utilizador:PJ1']]);
    expect(r).toMatchObject({ palavraPasseProvisoria: 'Prov123', pedido: { id: 'pd1' }, utilizador: { id: 'd1', nomeUtilizador: 'PJ1' } });
    expect(registo.auditoria[0]).toMatchObject({ u: { escolaId: 'e1' }, accao: 'redefinir_palavra_passe_director' });
  });

  it('a nota leva o director e a escola; o ficheiro do pedido tem o dia no nome', async () => {
    const { deps } = plataformaFalsa();
    expect(await new NotaPedidoPalavraPasse(deps).executar('e1')).toEqual({
      escola: { nome: 'Escola' }, hoje: '2026-12-21', director: { nome: 'Dir', email: 'dir@x.ao', nomeUtilizador: 'PJ1' } });
    const p = await new ObterPedidoAssinado(deps).executar('e1', 'pd1');
    expect(p.nome).toBe('pedido-palavra-passe-director-2026-12-21.pdf');
    expect(p.bytes.toString()).toBe('abc');
  });
});

describe('PlataformaController', () => {
  it('criar escola responde 201', async () => {
    const c = new PlataformaController({ casosDeUso: () => ({ criar: { executar: async () => ({ id: 'e9' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.criar({ bd: {}, utilizador: admin, dados: { body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 'e9' }]);
  });
});
