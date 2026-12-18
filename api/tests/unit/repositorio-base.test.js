import { describe, it, expect } from 'vitest';
import { RepositorioBase } from '../../src/repositorios/RepositorioBase.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { LigacaoBase } from '../../src/infra/ligacao.js';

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
});
