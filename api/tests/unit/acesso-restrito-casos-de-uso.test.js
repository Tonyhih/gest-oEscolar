import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  EstadoAcessoRestrito, AbrirAcessoRestrito, FecharAcessoRestrito, DefinirPedidoObrigatorio, MINUTOS_ABERTO,
} from '../../src/aplicacao/acessoRestrito/index.js';

// Fase 3: o acesso restrito do administrador com um repositório, um bcrypt e um contador de tentativas falsos.

const admin = { id: 'adm', perfil: 'admin_plataforma' };
const sessao = { jti: 'j1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function acessoFalso({ aberto, bloqueado = false } = {}) {
  const registo = { falhas: [], limpas: [], abertos: [], fechados: [], auditoria: [], definicoes: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    aberto: async () => aberto,
    hashDaPalavraPasse: async () => 'hash:Certa123',
    abrir: async (...a) => { registo.abertos.push(a); return '2027-01-01T10:15:00Z'; },
    fechar: async (...a) => registo.fechados.push(a),
    pedidoObrigatorio: async () => false,
    definirPedidoObrigatorio: async (...a) => registo.definicoes.push(a),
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
    ligacao: 'ligacao',
    credenciais: { comparar: async (t, h) => h === `hash:${t}` },
    tentativas: {
      chave: (u) => `chave:${u.id}`,
      exigirNaoBloqueado: async () => { if (bloqueado) throw Object.assign(new Error('Demasiadas tentativas'), { estado: 429 }); },
      registarFalha: async (c, ch) => registo.falhas.push([c, ch]),
      limparFalhas: async (c, ch) => registo.limpas.push([c, ch]),
    },
  };
  return { deps, registo };
}

describe('Acesso restrito', () => {
  it('estado: fechado sem jti ou sem registo; aberto com o fim', async () => {
    expect(await new EstadoAcessoRestrito(acessoFalso({ aberto: { ate: 'x' } }).deps).executar(admin, {})).toEqual({ aberto: false, ate: null });
    expect(await new EstadoAcessoRestrito(acessoFalso({ aberto: { ate: 'x' } }).deps).executar(admin, sessao)).toEqual({ aberto: true, ate: 'x' });
  });

  it('abrir: sem jti não; bloqueado não verifica; errada conta a falha e fica na auditoria', async () => {
    const semJti = await erro(new AbrirAcessoRestrito(acessoFalso().deps).executar(admin, {}, { palavraPasse: 'x' }));
    expect([semJti.estado, semJti.codigo]).toEqual([403, 'ACESSO_RESTRITO']);
    expect((await erro(new AbrirAcessoRestrito(acessoFalso({ bloqueado: true }).deps).executar(admin, sessao, { palavraPasse: 'Certa123' }))).estado).toBe(429);
    const { deps, registo } = acessoFalso();
    const e = await erro(new AbrirAcessoRestrito(deps).executar(admin, sessao, { palavraPasse: 'errada' }));
    expect([e.estado, e.codigo]).toEqual([422, 'PALAVRA_PASSE_ERRADA']);
    expect(registo.falhas).toEqual([['cliente-da-transaccao', 'chave:adm']]);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'acesso_restrito_recusado' });
  });

  it('abrir com a palavra-passe certa limpa as falhas e abre por MINUTOS_ABERTO', async () => {
    const { deps, registo } = acessoFalso();
    expect(await new AbrirAcessoRestrito(deps).executar(admin, sessao, { palavraPasse: 'Certa123' })).toEqual({ aberto: true, ate: '2027-01-01T10:15:00Z' });
    expect([registo.limpas, registo.abertos]).toEqual([[['cliente-da-transaccao', ['chave:adm']]], [['j1', 'adm', MINUTOS_ABERTO]]]);
    expect(registo.auditoria.map((a) => a.accao)).toEqual(['abrir_acesso_restrito']);
  });

  it('fechar e definir o pedido obrigatório (com o antes na auditoria)', async () => {
    const { deps, registo } = acessoFalso();
    expect(await new FecharAcessoRestrito(deps).executar(admin, sessao)).toEqual({ aberto: false });
    expect(registo.fechados).toEqual([['j1', 'adm']]);
    expect(await new DefinirPedidoObrigatorio(deps).executar(admin, { pedidoAssinadoObrigatorio: true })).toEqual({ pedidoAssinadoObrigatorio: true });
    expect(registo.auditoria.at(-1)).toMatchObject({ accao: 'actualizar_definicoes', antes: { pedidoAssinadoObrigatorio: false } });
  });
});
