import { describe, it, expect } from 'vitest';
import { RepositorioBase } from '../../src/repositorios/RepositorioBase.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { LigacaoBase } from '../../src/infra/ligacao.js';
import { PublicadorEventos, TrimestrePublicado } from '../../src/dominio/partilhado/eventos.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

/** Ligação falsa: devolve o contexto com que cada consulta correu. */
class LigacaoFalsa extends LigacaoBase {
  executar(contexto, fn) { return fn({ query: async (sql) => ({ rows: [{ sql, escola: contexto.escolaId }] }) }); }
}

class RepositorioTurmas extends RepositorioBase {
  listar() { return this.todos('SELECT * FROM turmas WHERE escola_id = $1', [this.escolaId]); }
}

describe('RepositorioBase', () => {
  it('não existe sem ContextoEscola nem com o contexto vazio', () => {
    const l = new LigacaoFalsa();
    expect(() => new RepositorioTurmas(l)).toThrow(/ContextoEscola/);
    expect(() => new RepositorioTurmas(l, { escolaId: A })).toThrow(/ContextoEscola/);
    expect(() => new RepositorioTurmas(l, ContextoEscola.nenhum())).toThrow(/escola/);
    expect(() => new RepositorioTurmas({ query() {} }, ContextoEscola.daEscola(A))).toThrow(/ligação do pedido/);
  });

  it('consulta no contexto da sua escola', async () => {
    const contexto = ContextoEscola.daEscola(A);
    const repo = new RepositorioTurmas(new LigacaoFalsa().usar(contexto), contexto);
    expect(repo.escolaId).toBe(A);
    expect(await repo.listar()).toEqual([{ sql: 'SELECT * FROM turmas WHERE escola_id = $1', escola: A }]);
  });

  it('recusa consultar se a ligação mudou para outra escola', async () => {
    const l = new LigacaoFalsa().usar(ContextoEscola.daEscola(A));
    const repo = new RepositorioTurmas(l, ContextoEscola.daEscola(A));
    l.usar(ContextoEscola.daEscola(B));
    await expect(repo.listar()).rejects.toThrow(/outro contexto/);
    expect(() => repo.transaccao(async () => {})).toThrow(/outro contexto/);
  });

  it('o contexto da plataforma serve para as acções do administrador', async () => {
    const contexto = ContextoEscola.plataforma();
    const repo = new RepositorioTurmas(new LigacaoFalsa().usar(contexto), contexto);
    expect(repo.escolaId).toBeNull();
    expect(await repo.um('SELECT 1')).toEqual({ sql: 'SELECT 1', escola: null });
  });

  it('não aceita um publicador que não seja um PublicadorEventos', () => {
    const contexto = ContextoEscola.daEscola(A);
    expect(() => new RepositorioTurmas(new LigacaoFalsa().usar(contexto), contexto, { publicador: {} })).toThrow(/PublicadorEventos/);
  });
});

/** Ligação falsa com transacção: guarda o que acontece (BEGIN, consultas, COMMIT ou ROLLBACK). */
class LigacaoComTransaccao extends LigacaoBase {
  passos = [];
  executar(contexto, fn) { return fn({ query: async (sql) => { this.passos.push(sql); return { rows: [] }; } }); }
}

describe('RepositorioBase: unidade de trabalho e eventos (F4.1)', () => {
  const U = { id: 'u1', escolaId: A };
  const montar = (publicador) => {
    const contexto = ContextoEscola.daEscola(A);
    const ligacao = new LigacaoComTransaccao().usar(contexto);
    return { ligacao, repo: new RepositorioTurmas(ligacao, contexto, { publicador }) };
  };

  it('publica os eventos no fim, com o cliente da transacção, antes do COMMIT', async () => {
    const publicador = new PublicadorEventos()
      .subscrever(TrimestrePublicado, async (e, { cliente }) => { await cliente.query(`AUDITORIA ${e.dados.trimestre}`); });
    const { ligacao, repo } = montar(publicador);
    const r = await repo.transaccao(async (cliente, eventos) => {
      await cliente.query('UPDATE');
      eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 2 }));
      return 'feito';
    });
    expect(r).toBe('feito');
    expect(ligacao.passos).toEqual(['BEGIN', 'UPDATE', 'AUDITORIA 2', 'COMMIT']);
  });

  it('se a operação falha a meio, nenhum observador corre e a transacção volta atrás', async () => {
    let chamado = false;
    const { ligacao, repo } = montar(new PublicadorEventos().subscrever('*', () => { chamado = true; }));
    await expect(repo.transaccao(async (cliente, eventos) => {
      eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
      await cliente.query('UPDATE');
      throw new Error('falhou a meio');
    })).rejects.toThrow('falhou a meio');
    expect(chamado).toBe(false);
    expect(ligacao.passos).toEqual(['BEGIN', 'UPDATE', 'ROLLBACK']);
  });

  it('se um observador falha, a operação inteira volta atrás', async () => {
    const { ligacao, repo } = montar(new PublicadorEventos().subscrever('*', () => { throw new Error('auditoria falhou'); }));
    await expect(repo.transaccao(async (cliente, eventos) => {
      await cliente.query('UPDATE');
      eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
    })).rejects.toThrow('auditoria falhou');
    expect(ligacao.passos).toEqual(['BEGIN', 'UPDATE', 'ROLLBACK']);
  });

  it('sem publicador, uma transacção sem eventos corre como antes, e com eventos falha em vez de os perder', async () => {
    const { ligacao, repo } = montar(null);
    await repo.transaccao(async (cliente) => { await cliente.query('UPDATE'); });
    expect(ligacao.passos).toEqual(['BEGIN', 'UPDATE', 'COMMIT']);
    await expect(repo.transaccao(async (cliente, eventos) => {
      eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
    })).rejects.toThrow(/sem publicador|não tem publicador/);
    expect(ligacao.passos.slice(3)).toEqual(['BEGIN', 'ROLLBACK']);
  });

  it('publicar() corre os eventos numa transacção própria', async () => {
    const vistos = [];
    const { ligacao, repo } = montar(new PublicadorEventos().subscrever('*', async (e, { cliente }) => { await cliente.query(`AUDITORIA ${e.tipo}`); vistos.push(e.tipo); }));
    await repo.publicar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
    expect(vistos).toEqual(['TrimestrePublicado']);
    expect(ligacao.passos).toEqual(['BEGIN', 'AUDITORIA TrimestrePublicado', 'COMMIT']);
  });
});
