import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  ObterDadosEscola, ActualizarDadosEscola, AutorizarTurmas, ObterLogotipo, GuardarLogotipo, ApagarLogotipo,
} from '../../src/aplicacao/escola/index.js';
import { EscolaController } from '../../src/controladores/EscolaController.js';

// Fase 3: os casos de uso dos dados da escola com um repositório falso (sem base de dados). Os testes de
// integração (dados-escola, logotipo, autorizacao-turmas…) continuam a provar o comportamento visto de fora.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1' };
const admin = { id: 'u9', perfil: 'admin_plataforma', escolaId: null };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
// PNG mínimo (assinatura + bytes): chega para a validação por assinatura
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64')}`;

function escolaFalsa({ logotipo = null, existe = true, havia = true } = {}) {
  const registo = { dados: [], contactos: [], autorizacoes: [], gravados: [], apagados: [], auditoria: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    dadosDaEscola: async (id) => ({ id, nome: 'Escola do Bairro', decreto_criacao: 'D. 1/2020', limite_aviso_faltas: 5 }),
    actualizarDados: async (id, d) => registo.dados.push({ id, ...d }),
    actualizarContacto: async (id, campo, valor) => registo.contactos.push([campo, valor]),
    autorizarTurmas: async (id, d) => {
      registo.autorizacoes.push(d);
      return { subpedagogico_cria_turmas: d.pedagogico ?? false, subadministrativo_cria_turmas: d.administrativo ?? true, secretaria_cria_planos: d.secretaria ?? false };
    },
    logotipo: async () => logotipo,
    existeEscola: async () => existe,
    gravarLogotipo: async (id, l, por) => registo.gravados.push({ id, tipo: l.tipo, por }),
    apagarLogotipo: async (id) => { registo.apagados.push(id); return havia; },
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
  };
  return { deps, registo };
}

describe('Ficha da escola', () => {
  it('devolve a ficha da escola do utilizador em camelCase', async () => {
    const { deps } = escolaFalsa();
    const r = await new ObterDadosEscola(deps).executar(director);
    expect(r).toMatchObject({ id: 'e1', decretoCriacao: 'D. 1/2020', limiteAvisoFaltas: 5 });
  });

  it('actualiza só os contactos enviados, apaga com texto vazio e regista na auditoria da transacção', async () => {
    const { deps, registo } = escolaFalsa();
    const dados = { decretoCriacao: 'D. 2/2021', telefone: '923000000', morada: '' };
    const r = await new ActualizarDadosEscola(deps).executar(director, dados);
    expect(registo.dados).toEqual([{ id: 'e1', ...dados }]);
    expect(registo.contactos).toEqual([['telefone', '923000000'], ['morada', null]]);
    expect(registo.auditoria).toEqual([{ executor: 'cliente-da-transaccao', entidade: 'escola', entidadeId: 'e1', accao: 'actualizar_dados', antes: null, depois: dados, justificacao: null }]);
    expect(r.nome).toBe('Escola do Bairro');
  });

  it('autoriza os subdirectores e a secretaria e devolve como ficou', async () => {
    const { deps, registo } = escolaFalsa();
    const r = await new AutorizarTurmas(deps).executar(director, { pedagogico: true });
    expect(r).toEqual({ pedagogico: true, administrativo: true, secretaria: false });
    expect(registo.auditoria[0]).toMatchObject({ accao: 'autorizar_turmas', depois: r });
  });
});

describe('Logótipo', () => {
  it('sem logótipo devolve imagem null; com logótipo devolve o data URL', async () => {
    expect(await new ObterLogotipo(escolaFalsa().deps).executar('e1')).toEqual({ imagem: null });
    const r = await new ObterLogotipo(escolaFalsa({ logotipo: { tipo: 'image/png', b64: 'QUJD\n' } }).deps).executar('e1');
    expect(r).toEqual({ imagem: 'data:image/png;base64,QUJD' });
  });

  it('o administrador guarda o logótipo de outra escola, com auditoria nessa escola', async () => {
    const { deps, registo } = escolaFalsa();
    expect(await new GuardarLogotipo(deps).executar(admin, 'e2', { imagem: PNG })).toEqual({ logotipo: true });
    expect(registo.gravados).toEqual([{ id: 'e2', tipo: 'image/png', por: 'u9' }]);
    expect(registo.auditoria[0]).toMatchObject({ entidadeId: 'e2', accao: 'logotipo' });
  });

  it('recusa um ficheiro que não é imagem e uma escola que não existe', async () => {
    const { deps, registo } = escolaFalsa();
    expect((await erro(new GuardarLogotipo(deps).executar(director, 'e1', { imagem: 'data:text/plain;base64,QQ==' }))).message)
      .toMatch(/JPEG, PNG ou WebP/);
    expect((await erro(new GuardarLogotipo(escolaFalsa({ existe: false }).deps).executar(admin, 'x', { imagem: PNG }))).estado)
      .toBe(404);
    expect(registo.gravados).toEqual([]);
  });

  it('apagar sem logótipo não regista nada na auditoria', async () => {
    const sem = escolaFalsa({ havia: false });
    expect(await new ApagarLogotipo(sem.deps).executar(director, 'e1')).toEqual({ logotipo: false });
    expect(sem.registo.auditoria).toEqual([]);
    const com = escolaFalsa();
    await new ApagarLogotipo(com.deps).executar(director, 'e1');
    expect(com.registo.auditoria[0]).toMatchObject({ accao: 'apagar_logotipo' });
  });
});

describe('EscolaController', () => {
  it('a direcção usa a sua escola; a plataforma usa a escola do :id', async () => {
    const chamadas = [];
    const casos = () => ({ logotipo: { executar: async (id) => { chamadas.push(id); return { imagem: null }; } } });
    const c = new EscolaController({ casosDeUso: casos });
    const res = { json: (x) => chamadas.push(x) };
    await c.logotipo({ bd: {}, utilizador: director, dados: {} }, res);
    await c.logotipoDaEscola({ bd: {}, utilizador: admin, dados: { params: { id: 'e7' } } }, res);
    expect(chamadas).toEqual(['e1', { imagem: null }, 'e7', { imagem: null }]);
  });
});
