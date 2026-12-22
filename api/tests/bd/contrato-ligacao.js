import { it, expect } from 'vitest';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { RepositorioBase } from '../../src/repositorios/RepositorioBase.js';
import { PublicadorEventos, DadosAlterados } from '../../src/dominio/partilhado/eventos.js';

/**
 * Teste de contrato da LigacaoBase (Fase 5, F5.3, padrão Adapter). A aplicação fala com a base de dados só pela
 * interface da LigacaoBase (usar, query, transaccao, libertar); o PGlite (testes, demonstração) e o PostgreSQL
 * (produção) são dois adaptadores dela. Os mesmos casos correm nos dois: tests/bd/contrato-ligacao-pglite.test.js
 * e tests/bd/ligacao-postgres.test.js (no CI, com o PostgreSQL 16 do serviço). Se um adaptador se portar de outra
 * maneira (a RLS, as transacções, a ordem das operações, os eventos antes do COMMIT), o teste dele falha.
 *
 * @param {() => { bd: any, escolaA: string, escolaB: string }} obter  a base de dados adaptada (bd.ligacao()) e
 *   duas escolas do seed, depois do beforeAll de quem chama
 */
export function casosDoContrato(obter) {
  const escola = (id) => ContextoEscola.daEscola(id);
  const contarCursos = (bd, id) => comContexto(bd, escola(id), async (l) => (await l.query('SELECT count(*)::int AS n FROM cursos')).rows[0].n);

  it('contrato: sem contexto não se vê nenhuma escola; com contexto, só a sua; a plataforma vê todas', async () => {
    const { bd, escolaA, escolaB } = obter();
    const escolasVistas = (contexto) => comContexto(bd, contexto, async (l) =>
      (await l.query('SELECT DISTINCT escola_id FROM turmas ORDER BY 1')).rows.map((r) => r.escola_id));
    expect(await escolasVistas(ContextoEscola.nenhum())).toEqual([]);
    expect(await escolasVistas(escola(escolaA))).toEqual([escolaA]);
    expect(await escolasVistas(escola(escolaB))).toEqual([escolaB]);
    expect((await escolasVistas(ContextoEscola.plataforma())).sort()).toEqual([escolaA, escolaB].sort());
  });

  it('contrato: a mesma ligação muda de escola entre operações', async () => {
    const { bd, escolaA, escolaB } = obter();
    await comContexto(bd, escola(escolaA), async (l) => {
      const ver = async () => (await l.query(`SELECT current_setting('app.escola_id', true) AS escola`)).rows[0].escola;
      expect(await ver()).toBe(escolaA);
      l.usar(escola(escolaB));
      expect(await ver()).toBe(escolaB);
      expect(() => l.usar('escola-a')).toThrow(/ContextoEscola/);
    });
  });

  it('contrato: a RLS não deixa escrever noutra escola', async () => {
    const { bd, escolaA, escolaB } = obter();
    await comContexto(bd, escola(escolaA), async (l) => {
      await expect(l.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Contrato', 'CTA', 'geral')`, [escolaB]))
        .rejects.toThrow(/row-level security/);
    });
  });

  it('contrato: uma transacção confirma tudo ou desfaz tudo', async () => {
    const { bd, escolaA } = obter();
    const antes = await contarCursos(bd, escolaA);
    await expect(comContexto(bd, escola(escolaA), (l) => l.transaccao(async (c) => {
      await c.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Contrato falhado', 'CTF', 'geral')`, [escolaA]);
      throw new Error('falhou a meio');
    }))).rejects.toThrow(/a meio/);
    expect(await contarCursos(bd, escolaA)).toBe(antes);
    await comContexto(bd, escola(escolaA), (l) => l.transaccao((c) =>
      c.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Contrato confirmado', 'CTC', 'geral')`, [escolaA])));
    expect(await contarCursos(bd, escolaA)).toBe(antes + 1);
  });

  it('contrato: as operações de um pedido correm uma de cada vez, pela ordem em que foram pedidas', async () => {
    const { bd, escolaA } = obter();
    const ordem = [];
    await comContexto(bd, escola(escolaA), async (l) => {
      await Promise.all([
        l.transaccao(async (c) => { await c.query('SELECT pg_sleep(0.02)'); ordem.push('transaccao'); }),
        l.query('SELECT 1').then(() => ordem.push('consulta')),
      ]);
    });
    expect(ordem).toEqual(['transaccao', 'consulta']);
  });

  it('contrato: depois de devolvida, a ligação recusa operações novas', async () => {
    const { bd, escolaA } = obter();
    const l = bd.ligacao().usar(escola(escolaA));
    await l.query('SELECT 1');
    await l.libertar();
    await expect(l.query('SELECT 1')).rejects.toThrow(/já foi devolvida/);
  });

  it('contrato: os eventos publicam-se dentro da transacção, antes do COMMIT; um observador que falha desfaz tudo', async () => {
    const { bd, escolaA } = obter();
    const u = { id: '00000000-0000-0000-0000-000000000000', escolaId: escolaA };
    const evento = () => new DadosAlterados(u, { entidade: 'curso', accao: 'contrato' });
    const publicadorQueGrava = new PublicadorEventos().subscrever('*', async (e, { cliente }) => {
      await cliente.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Pelo observador', 'CTO', 'geral')`, [escolaA]);
    }).fixar();
    const publicadorQueFalha = new PublicadorEventos().subscrever('*', async () => { throw new Error('observador falhou'); }).fixar();
    const antes = await contarCursos(bd, escolaA);

    await expect(comContexto(bd, escola(escolaA), (l) => new RepositorioBase(l, l.contexto, { publicador: publicadorQueFalha })
      .transaccao(async (c, eventos) => {
        await c.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Desfeito', 'CTD', 'geral')`, [escolaA]);
        eventos.registar(evento());
      }))).rejects.toThrow(/observador falhou/);
    expect(await contarCursos(bd, escolaA)).toBe(antes);

    await comContexto(bd, escola(escolaA), (l) => new RepositorioBase(l, l.contexto, { publicador: publicadorQueGrava })
      .transaccao(async (_c, eventos) => { eventos.registar(evento()); }));
    expect(await contarCursos(bd, escolaA)).toBe(antes + 1);
  });
}
