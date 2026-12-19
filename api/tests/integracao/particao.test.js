import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { garantirParticoes } from '../../src/bd/particoes.js';

// Notas e faltas partidas por ano lectivo (migração 026; docs/08-arquitectura-alvo.md, fase 3)
let ctx, escolaA, escolaB, anoActual;

beforeAll(async () => {
  ctx = await criarContexto();
  escolaA = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).id;
  escolaB = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).id;
  anoActual = new Date().getFullYear();
}, 60000);

const particoes = async (tabela) => (await ctx.todos(`
  SELECT c.relname, pg_get_expr(c.relpartbound, c.oid) AS limite FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
  WHERE i.inhparent = $1::regclass ORDER BY 1`, [tabela]));

describe('Partição por ano lectivo', () => {
  it('notas e faltas são tabelas partidas por intervalo do ano, com uma partição por omissão', async () => {
    const tipos = await ctx.todos(`SELECT relname, relkind FROM pg_class WHERE relname IN ('notas', 'faltas') ORDER BY 1`);
    expect(tipos).toEqual([{ relname: 'faltas', relkind: 'p' }, { relname: 'notas', relkind: 'p' }]);
    for (const t of ['notas', 'faltas']) {
      const ps = await particoes(t);
      const nomes = ps.map((p) => p.relname);
      for (let a = anoActual - 1; a <= anoActual + 2; a += 1) expect(nomes).toContain(`${t}_${a}`);
      expect(ps.find((p) => p.relname === `${t}_outros`).limite).toBe('DEFAULT');
    }
  });

  it('cada matrícula tem o ano do seu ano lectivo, e cada nota e falta o da sua matrícula', async () => {
    const errados = await ctx.um(`
      SELECT (SELECT count(*) FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
              WHERE m.ano <> left(al.designacao, 4)::int) AS matriculas,
             (SELECT count(*) FROM notas n JOIN matriculas m ON m.id = n.matricula_id WHERE n.ano <> m.ano) AS notas,
             (SELECT count(*) FROM faltas f JOIN matriculas m ON m.id = f.matricula_id WHERE f.ano <> m.ano) AS faltas`);
    expect(errados).toEqual({ matriculas: 0, notas: 0, faltas: 0 });
    const { n } = await ctx.um('SELECT count(*)::int AS n FROM notas');
    expect(n).toBeGreaterThan(100);
  });

  it('as linhas ficam na partição do seu ano (nada na partição por omissão)', async () => {
    const r = await ctx.todos(`
      SELECT tableoid::regclass::text AS particao, min(ano) AS de, max(ano) AS ate FROM notas GROUP BY 1
      UNION ALL
      SELECT tableoid::regclass::text, min(ano), max(ano) FROM faltas GROUP BY 1`);
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      expect(p.particao).toMatch(/^(notas|faltas)_\d{4}$/);
      expect(p.particao.endsWith(`_${p.de}`) && p.de === p.ate).toBe(true);
    }
  });

  it('uma nota com o ano errado é recusada (chave estrangeira com o ano da matrícula)', async () => {
    const n = await ctx.um('SELECT * FROM notas LIMIT 1');
    await expect(ctx.um(`
      INSERT INTO notas (escola_id, matricula_id, disciplina_id, trimestre, lancada_por, ano)
      VALUES ($1, $2, $3, 1, $4, $5)`, [n.escola_id, n.matricula_id, n.disciplina_id, n.lancada_por, n.ano + 1]))
      .rejects.toThrow(/foreign key|chave estrangeira/i);
  });

  it('não se muda o ano de um ano lectivo com matrículas; a designação com o mesmo ano muda', async () => {
    const al = await ctx.um(`SELECT al.id, al.designacao FROM anos_lectivos al
                             WHERE EXISTS (SELECT 1 FROM matriculas m WHERE m.ano_lectivo_id = al.id) LIMIT 1`);
    const [a, b] = al.designacao.split('/').map(Number);
    await expect(ctx.um('UPDATE anos_lectivos SET designacao = $2 WHERE id = $1', [al.id, `${a + 1}/${b + 1}`]))
      .rejects.toThrow(/já tem matrículas/);
    await ctx.um('UPDATE anos_lectivos SET designacao = $2 WHERE id = $1', [al.id, `${a}/${b}`]);
  });

  it('a API recusa mudar o ano de um ano lectivo com matrículas, com uma mensagem clara', async () => {
    const al = await ctx.um(`SELECT al.id, al.designacao FROM anos_lectivos al
                             WHERE al.escola_id = $1 AND EXISTS (SELECT 1 FROM matriculas m WHERE m.ano_lectivo_id = al.id) LIMIT 1`, [escolaA]);
    const [a, b] = al.designacao.split('/').map(Number);
    const r = await ctx.como('director@lda101.test').patch(`/anos-lectivos/${al.id}`).send({ designacao: `${a + 5}/${b + 5}` });
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/matrículas/);
  });

  it('criar as partições é idempotente e cria as dos anos seguintes', async () => {
    const antes = (await particoes('notas')).length;
    await garantirParticoes({ query: (s, p) => ctx.todos(s, p).then((rows) => ({ rows })) }, anoActual);
    expect((await particoes('notas')).length).toBe(antes);
    await garantirParticoes({ query: (s, p) => ctx.todos(s, p).then((rows) => ({ rows })) }, anoActual + 5);
    const nomes = (await particoes('notas')).map((p) => p.relname);
    expect(nomes).toContain(`notas_${anoActual + 7}`);
  });

  it('uma partição lida directamente também só mostra a escola do pedido', async () => {
    const p = `notas_${(await ctx.um('SELECT ano FROM notas LIMIT 1')).ano}`;
    const contar = (contexto, sql, params) => comContexto(ctx.bdApp, contexto, async (l) => Number((await l.query(sql, params)).rows[0].n));
    expect(await contar(ContextoEscola.nenhum(), `SELECT count(*) AS n FROM ${p}`)).toBe(0);
    expect(await contar(ContextoEscola.daEscola(escolaA), `SELECT count(*) AS n FROM ${p} WHERE escola_id <> $1`, [escolaA])).toBe(0);
    expect(await contar(ContextoEscola.daEscola(escolaA), `SELECT count(*) AS n FROM ${p}`)).toBeGreaterThan(0);
    expect(await contar(ContextoEscola.daEscola(escolaB), `SELECT count(*) AS n FROM ${p} WHERE escola_id = $1`, [escolaA])).toBe(0);
  });

  it('as consultas de uma matrícula só lêem a partição do seu ano (vista dos resultados)', async () => {
    const m = await ctx.um('SELECT matricula_id FROM notas LIMIT 1');
    const plano = (await ctx.todos(`EXPLAIN (COSTS OFF) SELECT * FROM v_resultados_disciplina WHERE matricula_id = $1`, [m.matricula_id]))
      .map((r) => r['QUERY PLAN']).join('\n');
    // Poda em tempo de execução: o plano tem as partições, mas só a do ano da matrícula é lida
    const exec = (await ctx.todos(`EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT * FROM v_resultados_disciplina WHERE matricula_id = $1`, [m.matricula_id]))
      .map((r) => r['QUERY PLAN']).join('\n');
    expect(plano).toMatch(/notas_\d{4}/);
    expect(exec).toMatch(/never executed|Subplans Removed/);
  });
});
