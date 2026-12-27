import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { aplicarMigracoes } from '../../src/bd/migracoes.js';
import { concederPermissoes, usarPapelPlataforma } from '../../src/bd/permissoes.js';
import { semear } from '../../scripts/demonstracao/seed.js';
import { criarBdPostgres } from '../../src/config/bd.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { casosDoContrato } from './contrato-ligacao.js';
import { casosDaNumeracao } from './numeracao-concorrente.js';
import { casosDosPagamentos } from './pagamentos-concorrentes.js';
import { casosDaCadeia } from './cadeia-concorrente.js';
import { casosDaAssinatura } from './assinatura-concorrente.js';
import { casosDosEnvios } from './envios-concorrentes.js';

// A ligação por pedido num PostgreSQL verdadeiro (o PGlite dos outros testes tem uma só sessão).
// Precisa de um servidor descartável: TESTE_PG_URL com um superutilizador (no CI, um contentor postgres).
// Monta-o como no Neon: um dono das tabelas sem superutilizador, que cria o papel da API e corre as migrações.
const URL_ADMIN = process.env.TESTE_PG_URL;
const BASE = 'pjschool_rls_teste';
const SENHA = 'so-para-este-teste';

const urlCom = (utilizador, base) => {
  const u = new URL(URL_ADMIN);
  u.username = utilizador;
  u.password = SENHA;
  u.pathname = `/${base}`;
  return u.toString();
};

async function comCliente(url, fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

let bd, escolaA, escolaB;
const ver = (l) => l.query(`SELECT current_user AS papel, current_setting('app.escola_id', true) AS escola`).then((r) => r.rows[0]);

describe.skipIf(!URL_ADMIN)('Ligação por pedido no PostgreSQL (RLS)', { timeout: 120000 }, () => {
  beforeAll(async () => {
    await comCliente(URL_ADMIN, async (c) => {
      await c.query(`DROP DATABASE IF EXISTS ${BASE}`);
      for (const papel of ['pjschool_app', 'pjschool_plataforma', 'dono_teste']) await c.query(`DROP ROLE IF EXISTS ${papel}`);
      await c.query(`CREATE ROLE dono_teste LOGIN CREATEROLE PASSWORD '${SENHA}'`);
      await c.query(`CREATE DATABASE ${BASE} OWNER dono_teste`);
    });
    // O dono cria o papel da API e corre as migrações (como o Render: migrar.js)
    await comCliente(urlCom('dono_teste', BASE), async (c) => {
      await c.query(`CREATE ROLE pjschool_app LOGIN PASSWORD '${SENHA}'`);
      await aplicarMigracoes(c);
      expect(await concederPermissoes(c)).toBe(true);
      await c.query('BEGIN');
      await semear(c, { palavraPasse: 'Teste#2026' });
      await c.query('COMMIT');
      escolaA = (await c.query(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).rows[0].id;
      escolaB = (await c.query(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).rows[0].id;
    });
    bd = criarBdPostgres({ databaseUrl: urlCom('pjschool_app', BASE), producao: false, poolMax: 2 });
  });

  afterAll(async () => { await bd?.fechar(); });

  // F5.3: os mesmos casos do contrato que correm no PGlite (contrato-ligacao-pglite.test.js)
  casosDoContrato(() => ({ bd, escolaA, escolaB }));

  it('sem contexto, a API não vê linhas de nenhuma escola', async () => {
    expect((await bd.query('SELECT count(*)::int AS n FROM alunos')).rows[0].n).toBe(0);
    expect((await bd.query('SELECT count(*)::int AS n FROM escolas')).rows[0].n).toBe(0);
  });

  it('cada contexto vê só a sua escola; a plataforma vê todas', async () => {
    const escolas = (contexto) => comContexto(bd, contexto, async (l) => (await l.query('SELECT DISTINCT escola_id FROM turmas ORDER BY 1')).rows.map((r) => r.escola_id));
    expect(await escolas(ContextoEscola.daEscola(escolaA))).toEqual([escolaA]);
    expect(await escolas(ContextoEscola.daEscola(escolaB))).toEqual([escolaB]);
    expect((await escolas(ContextoEscola.plataforma())).sort()).toEqual([escolaA, escolaB].sort());
  });

  it('a mesma ligação alterna de escola e de papel', async () => {
    await comContexto(bd, ContextoEscola.sistema(), async (l) => {
      expect(await ver(l)).toEqual({ papel: 'pjschool_plataforma', escola: '' });
      l.usar(ContextoEscola.daEscola(escolaA));
      expect(await ver(l)).toEqual({ papel: 'pjschool_app', escola: escolaA });
      l.usar(ContextoEscola.daEscola(escolaB));
      expect(await ver(l)).toEqual({ papel: 'pjschool_app', escola: escolaB });
    });
  });

  it('cada ligação volta ao pool sem papel nem escola (o pedido seguinte não herda nada)', async () => {
    // Com poolMax 2, estas ligações reutilizam os mesmos clientes
    for (let i = 0; i < 4; i++) {
      await comContexto(bd, i % 2 ? ContextoEscola.plataforma() : ContextoEscola.daEscola(escolaA), (l) => l.query('SELECT 1'));
      const r = (await bd.query(`SELECT current_user AS papel, current_setting('app.escola_id', true) AS escola`)).rows[0];
      expect(r).toEqual({ papel: 'pjschool_app', escola: '' });
    }
  });

  it('pedidos de escolas diferentes ao mesmo tempo não se misturam (mais pedidos do que clientes no pool)', async () => {
    const pedido = (id) => comContexto(bd, ContextoEscola.daEscola(id), async (l) => {
      const [x, y] = await Promise.all([l.query('SELECT DISTINCT escola_id FROM alunos'), l.query('SELECT pg_sleep(0.01), 1')]);
      expect(y.rows.length).toBe(1);
      return x.rows.map((r) => r.escola_id);
    });
    const ids = Array.from({ length: 12 }, (_, i) => (i % 2 ? escolaB : escolaA));
    expect(await Promise.all(ids.map(pedido))).toEqual(ids.map((id) => [id]));
  });

  it('a API não herda o papel da plataforma e não escreve noutra escola', async () => {
    await comContexto(bd, ContextoEscola.daEscola(escolaA), async (l) => {
      await expect(l.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'X', 'X', 'geral')`, [escolaB]))
        .rejects.toThrow(/row-level security/);
      // Mesmo que um erro de código mude app.escola_id para vazio, não vê nada
      await l.query(`SELECT set_config('app.escola_id', '', false)`);
      expect((await l.query('SELECT count(*)::int AS n FROM alunos')).rows[0].n).toBe(0);
    });
  });

  it('as transacções confirmam ou desfazem tudo, no contexto da escola', async () => {
    const contar = () => comContexto(bd, ContextoEscola.daEscola(escolaA), async (l) => (await l.query('SELECT count(*)::int AS n FROM cursos')).rows[0].n);
    const antes = await contar();
    await expect(comContexto(bd, ContextoEscola.daEscola(escolaA), (l) => l.transaccao(async (c) => {
      await c.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Temporário', 'TMP', 'geral')`, [escolaA]);
      throw new Error('falhou a meio');
    }))).rejects.toThrow(/a meio/);
    expect(await contar()).toBe(antes);
    await comContexto(bd, ContextoEscola.daEscola(escolaA), (l) => l.transaccao((c) =>
      c.query(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Novo', 'NOV', 'geral')`, [escolaA])));
    expect(await contar()).toBe(antes + 1);
  });

  it('pausar devolve o cliente ao pool; a operação seguinte pede outro, com o mesmo contexto (fase 3)', async () => {
    const l1 = bd.ligacao().usar(ContextoEscola.daEscola(escolaA));
    const l2 = bd.ligacao().usar(ContextoEscola.daEscola(escolaB));
    const l3 = bd.ligacao().usar(ContextoEscola.daEscola(escolaB));
    try {
      await l1.query('SELECT 1');
      await l2.query('SELECT 1'); // os 2 clientes do pool estão presos
      await l1.pausar();          // como um pedido à espera de um PDF
      const r = await Promise.race([l3.query('SELECT 1 AS ok'), new Promise((_, f) => setTimeout(() => f(new Error('sem cliente livre')), 2000))]);
      expect(r.rows[0].ok).toBe(1);
      await l3.libertar();
      expect(await ver(l1)).toEqual({ papel: 'pjschool_app', escola: escolaA });
      // Dentro de uma transacção não faz nada (não espera por si própria)
      const n = await l1.transaccao(async (c) => { await l1.pausar(); return (await c.query('SELECT count(*)::int AS n FROM turmas')).rows[0].n; });
      expect(n).toBeGreaterThan(0);
    } finally {
      await Promise.all([l1.libertar(), l2.libertar(), l3.libertar()]);
    }
  });

  it('os scripts ligados como a API passam para o papel da plataforma', async () => {
    await comCliente(urlCom('pjschool_app', BASE), async (c) => {
      await usarPapelPlataforma(c);
      expect((await c.query('SELECT count(*)::int AS n FROM escolas')).rows[0].n).toBeGreaterThanOrEqual(2);
    });
  });

  // Facturação electrónica, entregas 4 a 6. Correm aqui porque os papéis da base de dados são do servidor inteiro: dois
  // ficheiros de testes ao mesmo tempo apagavam-nos um ao outro
  const servidor = () => ({
    escolaA, escolaB, urlDaApi: urlCom('pjschool_app', BASE),
    criarBd: (poolMax) => criarBdPostgres({ databaseUrl: urlCom('pjschool_app', BASE), producao: false, poolMax }),
    comoDono: (fn) => comCliente(urlCom('dono_teste', BASE), fn),
    comClienteDaApi: (fn) => comCliente(urlCom('pjschool_app', BASE), fn),
    terminarLigacao: (pid) => comCliente(URL_ADMIN, (c) => c.query('SELECT pg_terminate_backend($1)', [pid])),
  });
  casosDaNumeracao(servidor);
  casosDosPagamentos(servidor);
  casosDaCadeia(servidor);
  casosDaAssinatura(() => ({ ...servidor(), escolaB }));
  casosDosEnvios(() => ({ ...servidor(), escolaB }));
});
