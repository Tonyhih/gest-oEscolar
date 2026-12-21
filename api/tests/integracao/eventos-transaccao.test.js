import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto } from './contexto.js';
import { RepositorioBase } from '../../src/repositorios/RepositorioBase.js';
import { registar } from '../../src/repositorios/RepositorioAuditoria.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { DadosAlterados, PublicadorEventos } from '../../src/dominio/partilhado/eventos.js';

/**
 * F4.1, risco da Fase 4: os observadores correm dentro da unidade de trabalho. Com o PostgreSQL (PGlite) e a RLS,
 * uma falha a meio não deixa nem a alteração nem a auditoria, e uma auditoria que falha desfaz a alteração.
 */
class RepositorioSalas extends RepositorioBase {
  sala(turmaId) { return this.um('SELECT sala FROM turmas WHERE id = $1', [turmaId]); }
  auditorias(turmaId) { return this.todos(`SELECT accao FROM auditoria WHERE entidade_id = $1 AND accao = 'teste_eventos'`, [turmaId]); }
}

describe('Eventos publicados na transacção (F4.1)', () => {
  let ctx; let escolaId; let turmaId; let autor;

  beforeAll(async () => {
    ctx = await criarContexto();
    ({ escola_id: escolaId, id: turmaId } = (await ctx.bd.query('SELECT id, escola_id FROM turmas ORDER BY nome LIMIT 1')).rows[0]);
    const u = (await ctx.bd.query('SELECT id FROM utilizadores WHERE escola_id = $1 LIMIT 1', [escolaId])).rows[0];
    autor = { id: u.id, escolaId };
  });

  const montar = (observadorExtra) => {
    const publicador = new PublicadorEventos()
      .subscrever('*', (e, { cliente }) => registar(cliente, e.autor, e.registoAuditoria()));
    if (observadorExtra) publicador.subscrever('*', observadorExtra);
    const contexto = ContextoEscola.daEscola(escolaId);
    return new RepositorioSalas(ctx.bdApp.ligacao().usar(contexto), contexto, { publicador });
  };

  const mudarSala = (repo, sala, falhar) => repo.transaccao(async (cliente, eventos) => {
    await cliente.query('UPDATE turmas SET sala = $2 WHERE id = $1', [turmaId, sala]);
    eventos.registar(new DadosAlterados(autor, { entidade: 'turma', entidadeId: turmaId, accao: 'teste_eventos', depois: { sala } }));
    if (falhar) throw new Error('falhou a meio');
  });

  it('com sucesso, a alteração e a auditoria ficam gravadas juntas', async () => {
    const repo = montar();
    await mudarSala(repo, 'Sala E1');
    expect((await repo.sala(turmaId)).sala).toBe('Sala E1');
    expect((await repo.auditorias(turmaId)).length).toBe(1);
  });

  it('com uma falha a meio da operação, não fica nem a alteração nem a auditoria', async () => {
    const repo = montar();
    await expect(mudarSala(repo, 'Sala E2', true)).rejects.toThrow('falhou a meio');
    expect((await repo.sala(turmaId)).sala).toBe('Sala E1');
    expect((await repo.auditorias(turmaId)).length).toBe(1);
  });

  it('se um observador falha depois da auditoria, a alteração e a auditoria voltam atrás', async () => {
    const repo = montar(() => { throw new Error('aviso falhou'); });
    await expect(mudarSala(repo, 'Sala E3')).rejects.toThrow('aviso falhou');
    expect((await repo.sala(turmaId)).sala).toBe('Sala E1');
    expect((await repo.auditorias(turmaId)).length).toBe(1);
  });
});
