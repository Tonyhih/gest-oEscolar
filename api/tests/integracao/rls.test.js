import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';

// Isolamento entre escolas na base de dados (RLS, migração 025; docs/08-arquitectura-alvo.md, fase 1)
let ctx, escolaA, escolaB, tabelas;
const escola = (id) => ContextoEscola.daEscola(id);
const contar = (contexto, sql, p) => comContexto(ctx.bdApp, contexto, async (l) => Number((await l.query(sql, p)).rows[0].n));

beforeAll(async () => {
  ctx = await criarContexto();
  escolaA = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).id;
  escolaB = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).id;
  tabelas = (await ctx.todos(`
    SELECT c.table_name AS t FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'escola_id' AND tb.table_type = 'BASE TABLE'
    ORDER BY 1`)).map((r) => r.t);
}, 60000);

describe('Todas as tabelas de uma escola têm RLS (falha se uma tabela nova ficar sem)', () => {
  it('cada tabela com escola_id tem a RLS ligada e as políticas da escola e da plataforma', async () => {
    expect(tabelas.length).toBeGreaterThan(30);
    const sem = await ctx.todos(`
      SELECT c.relname FROM pg_class c
      WHERE c.relname = ANY($1) AND c.relnamespace = 'public'::regnamespace
        AND (NOT c.relrowsecurity
             OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'escola_do_pedido')
             OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'plataforma'))`,
    [[...tabelas, 'escolas', 'avisos_lidos', 'pedidos_idempotentes']]);
    expect(sem.map((r) => r.relname)).toEqual([]);
  });

  it('só ficam sem RLS as tabelas que não pertencem a uma escola', async () => {
    const semRls = await ctx.todos(`
      SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity
      ORDER BY 1`);
    expect(semRls.map((r) => r.relname)).toEqual(['classes_catalogo', 'migracoes', 'sessoes_terminadas', 'tentativas_entrada']);
  });

  it('as vistas lêem as tabelas com a RLS de quem consulta (security_invoker)', async () => {
    const vistas = await ctx.todos(`
      SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'v'
        AND NOT coalesce('security_invoker=true' = ANY(reloptions), false)`);
    expect(vistas).toEqual([]);
  });

  it('a API não herda o papel da plataforma: só o usa quando passa para ele', async () => {
    const r = await ctx.um(`SELECT rolinherit FROM pg_roles WHERE rolname = 'pjschool_app'`);
    expect(r.rolinherit).toBe(false);
    const p = await ctx.um(`SELECT rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname = 'pjschool_plataforma'`);
    expect(p).toEqual({ rolcanlogin: false, rolbypassrls: false });
  });
});

describe('O que cada contexto vê', () => {
  it('sem escola, a API não vê nenhuma linha de nenhuma tabela', async () => {
    for (const t of [...tabelas, 'escolas', 'avisos_lidos', 'pedidos_idempotentes', 'v_resultados_disciplina']) {
      expect(await contar(ContextoEscola.nenhum(), `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
    }
  });

  it('com a escola A, nenhuma tabela devolve linhas da escola B, e as da A estão lá', async () => {
    let comLinhas = 0;
    for (const t of tabelas) {
      expect(await contar(escola(escolaA), `SELECT count(*) AS n FROM ${t} WHERE escola_id IS DISTINCT FROM $1`, [escolaA]), t).toBe(0);
      if (await contar(escola(escolaA), `SELECT count(*) AS n FROM ${t}`)) comLinhas += 1;
    }
    expect(comLinhas).toBeGreaterThanOrEqual(15);
    expect(await contar(escola(escolaA), 'SELECT count(*) AS n FROM escolas')).toBe(1);
    expect(await contar(escola(escolaA), 'SELECT count(*) AS n FROM v_resultados_disciplina WHERE escola_id <> $1', [escolaA])).toBe(0);
  });

  it('o administrador da plataforma vê as duas escolas', async () => {
    expect(await contar(ContextoEscola.plataforma(), 'SELECT count(DISTINCT escola_id) AS n FROM alunos')).toBeGreaterThanOrEqual(2);
    expect(await contar(ContextoEscola.sistema(), 'SELECT count(*) AS n FROM escolas')).toBeGreaterThanOrEqual(2);
  });

  it('a mesma ligação alterna de escola sem misturar os dados', async () => {
    await comContexto(ctx.bdApp, escola(escolaA), async (l) => {
      const a = (await l.query('SELECT DISTINCT escola_id FROM turmas')).rows;
      l.usar(escola(escolaB));
      const b = (await l.query('SELECT DISTINCT escola_id FROM turmas')).rows;
      l.usar(ContextoEscola.nenhum());
      const nada = (await l.query('SELECT count(*)::int AS n FROM turmas')).rows[0].n;
      expect(a).toEqual([{ escola_id: escolaA }]);
      expect(b).toEqual([{ escola_id: escolaB }]);
      expect(nada).toBe(0);
    });
  });

  it('pedidos de duas escolas ao mesmo tempo não vêem o contexto um do outro', async () => {
    const ver = (id) => comContexto(ctx.bdApp, escola(id), async (l) => (await l.query('SELECT DISTINCT escola_id FROM alunos')).rows);
    const r = await Promise.all([ver(escolaA), ver(escolaB), ver(escolaA), ver(escolaB)]);
    expect(r).toEqual([[{ escola_id: escolaA }], [{ escola_id: escolaB }], [{ escola_id: escolaA }], [{ escola_id: escolaB }]]);
  });
});

describe('O que cada contexto altera', () => {
  it('não cria linhas noutra escola', async () => {
    await expect(comContexto(ctx.bdApp, escola(escolaA), (l) => l.query(
      `INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Intruso', 'INT', 'geral')`, [escolaB])))
      .rejects.toThrow(/row-level security/);
  });

  it('não altera nem apaga linhas de outra escola (não as encontra)', async () => {
    const r = await comContexto(ctx.bdApp, escola(escolaA), (l) => l.query(
      `UPDATE alunos SET nome = nome WHERE escola_id = $1`, [escolaB]));
    expect(r.rowCount ?? r.affectedRows).toBe(0);
  });

  it('não muda uma linha da sua escola para outra escola', async () => {
    const turma = await ctx.um('SELECT id FROM turmas WHERE escola_id = $1 LIMIT 1', [escolaA]);
    await expect(comContexto(ctx.bdApp, escola(escolaA), (l) => l.query(
      'UPDATE turmas SET escola_id = $2 WHERE id = $1', [turma.id, escolaB])))
      .rejects.toThrow(/row-level security|violates foreign key/);
  });
});

describe('ContextoEscola e a ligação do pedido', () => {
  it('só se cria com os métodos próprios e com um UUID válido', () => {
    expect(() => new ContextoEscola()).toThrow(TypeError);
    expect(() => ContextoEscola.daEscola("x'; RESET ROLE; --")).toThrow(TypeError);
    expect(() => ContextoEscola.daEscola(undefined)).toThrow(TypeError);
    expect(ContextoEscola.daEscola(escolaA.toUpperCase()).escolaId).toBe(escolaA);
    expect(ContextoEscola.doUtilizador({ perfil: 'admin_plataforma', escolaId: null }).todasAsEscolas).toBe(true);
    expect(ContextoEscola.doUtilizador({ perfil: 'director', escolaId: escolaA }).escolaId).toBe(escolaA);
    expect(Object.isFrozen(ContextoEscola.nenhum())).toBe(true);
  });

  it('a ligação só aceita um ContextoEscola e recusa operações depois de devolvida', async () => {
    const l = ctx.bdApp.ligacao();
    expect(() => l.usar({ escolaId: escolaA })).toThrow(TypeError);
    l.usar(escola(escolaA));
    await l.query('SELECT 1');
    await l.libertar();
    await expect(l.query('SELECT 1')).rejects.toThrow(/devolvida/);
  });

  it('uma transacção que falha não deixa nada gravado', async () => {
    const antes = await contar(escola(escolaA), 'SELECT count(*) AS n FROM cursos');
    await expect(comContexto(ctx.bdApp, escola(escolaA), (l) => l.transaccao(async (c) => {
      await c.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Temporário', 'TMP', 'geral')`, [escolaA]);
      throw new Error('falhou a meio');
    }))).rejects.toThrow(/a meio/);
    expect(await contar(escola(escolaA), 'SELECT count(*) AS n FROM cursos')).toBe(antes);
  });
});
