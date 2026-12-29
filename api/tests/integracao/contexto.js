import request from 'supertest';
import { PGlite } from '@electric-sql/pglite';
import { aplicarMigracoes } from '../../src/bd/migracoes.js';
import { semear, semearDemonstracao } from '../../scripts/demonstracao/seed.js';
import { criarApp } from '../../src/app.js';
import { concederPermissoes, PAPEL_APP } from '../../src/bd/permissoes.js';
import { calendarioDemo } from '../../scripts/demonstracao/calendario-demo.js';
import { adaptarPglite } from '../../src/infra/bd-pglite.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { medirAuditoria } from './medir-auditoria.js';

export const PALAVRA_PASSE = 'Teste#2026';

/** O calendário do seed, relativo a hoje (o 1.º trimestre, aberto, contém sempre o dia de hoje). */
export const CAL = calendarioDemo();
/** «Mês Ano» do mês `k` do ano lectivo, como nas descrições das propinas (0 e 1 já passaram) */
export const mesLectivo = (k) => `${CAL.mes(k).nome} ${CAL.mes(k).ano}`;

/**
 * Cria uma API completa com uma base de dados PostgreSQL em memória, migrada e com o seed.
 * Devolve helpers para pedidos autenticados.
 */
export async function criarContexto({ limiteLogin = 1000, demonstracao = false,
  limiteGeral = { limite: 1e6, janelaMs: 60000 }, limiteCaros = { limite: 1e6, janelaMs: 60000 }, facturacao = null } = {}) {
  const pglite = new PGlite({ parsers: { 1700: (v) => (v === null ? null : Number(v)), 1082: (v) => v } });
  await aplicarMigracoes(pglite);
  await pglite.query('BEGIN');
  await semear(pglite, { palavraPasse: PALAVRA_PASSE });
  if (demonstracao) await semearDemonstracao(pglite, { palavraPasse: PALAVRA_PASSE });
  await pglite.query('COMMIT');
  // A API corre como em produção: com o papel que só lê e escreve dados (revisão de segurança, etapa 03)
  // e com a RLS: cada pedido só vê a sua escola (fase 1 da arquitectura-alvo)
  await pglite.query(`CREATE ROLE ${PAPEL_APP}`);
  await concederPermissoes(pglite);

  const bdApp = adaptarPglite(pglite);
  // Para preparar dados nos testes: as permissões da API, em todas as escolas (papel da plataforma)
  const plataforma = () => bdApp.ligacao().usar(ContextoEscola.plataforma());
  const bd = { query: (sql, p) => plataforma().query(sql, p), transaccao: (fn) => plataforma().transaccao(fn) };
  const config = {
    producao: false,
    jwt: { segredo: 'segredo-de-teste-com-mais-de-32-caracteres', expira: '1h' },
    corsOrigens: ['http://localhost:5173'],
    limiteLogin,
    limitePedidos: limiteLogin,
    limiteGeral,
    limiteCaros,
    facturacao, // a PJ Facturação (RF122): null, como num servidor sem ela
  };
  let app = criarApp({ bd: bdApp, config });
  const { facturacao: trabalho } = app.locals;
  // F0.3: com MEDIR_AUDITORIA, regista que escritas acrescentam linhas à auditoria (medir-auditoria.js)
  if (process.env.MEDIR_AUDITORIA) app = medirAuditoria(app, pglite, process.env.MEDIR_AUDITORIA);
  const tokens = new Map();

  const ctx = {
    app, bd, bdApp, config, facturacao: trabalho,
    /** Faz login (com cache) e devolve o token. */
    async token(email, palavraPasse = PALAVRA_PASSE) {
      if (!tokens.has(email)) {
        const r = await request(app).post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, ...(email === ADMIN ? { perfil: 'plataforma' } : {}) });
        if (r.status !== 200) throw new Error(`Login falhou para ${email}: ${r.status} ${JSON.stringify(r.body)}`);
        tokens.set(email, r.body.token);
      }
      return tokens.get(email);
    },
    /**
     * Os testes nomeiam a conta da equipa pelo email e entram com o número dela (4827), a forma principal de
     * entrar. Outros identificadores (telemóvel, processo, email do encarregado ou da plataforma) ficam.
     */
    async numero(email) {
      if (typeof email !== 'string' || !email.includes('@')) return email;
      const [conta] = (await bd.query(`SELECT nome_utilizador FROM utilizadores WHERE lower(email) = lower($1)
        AND perfil NOT IN ('admin_plataforma', 'aluno', 'encarregado')`, [email])).rows;
      return conta?.nome_utilizador ?? email;
    },
    /** Guarda o token devolvido pela API (por exemplo, depois de trocar a palavra-passe). */
    guardarToken(email, token) { tokens.set(email, token); },
    /** Pedido autenticado: ctx.como('secretaria@lda101.test').get('/alunos') */
    como(email) {
      const pedido = (metodo) => (caminho) => {
        const req = request(app)[metodo](`/api/v1${caminho}`);
        const original = req.then.bind(req);
        // O token é obtido de forma assíncrona antes de enviar
        req.then = (ok, falha) => ctx.token(email).then((t) => { req.set('Authorization', `Bearer ${t}`); return original(ok, falha); });
        return req;
      };
      return { get: pedido('get'), post: pedido('post'), put: pedido('put'), patch: pedido('patch'), delete: pedido('delete') };
    },
    anonimo: () => request(app),
    /** Primeira linha de uma consulta SQL directa (para obter ids do seed). */
    um: async (sql, p) => (await pglite.query(sql, p)).rows[0],
    todos: async (sql, p) => (await pglite.query(sql, p)).rows,
  };
  return ctx;
}

// E-mails do seed
export const A = {
  director: 'director@lda101.test', secretaria: 'secretaria@lda101.test',
  lurdes: 'lurdes@lda101.test', // LP, HIS, EMC, GEO; dirige a Iniciação A e a 6.ª A
  adao: 'adao@lda101.test',     // MAT, CN, FIS; dirige a 7.ª A e a 9.ª A
  subPedagogico: 'subpedagogico@lda101.test', subAdministrativo: 'subadministrativo@lda101.test',
};
export const B = {
  director: 'director@hbo201.test', secretaria: 'secretaria@hbo201.test', coordenador: 'coordenador@hbo201.test',
  rui: 'rui@hbo201.test', marta: 'marta@hbo201.test',
};
export const ADMIN = 'admin@plataforma.test';

/** id da turma de uma classe (codigo) de uma escola (codigo). */
export const turmaDe = (ctx, escola, classe) => ctx.um(`
  SELECT t.id FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN escolas e ON e.id = t.escola_id
  WHERE e.codigo = $1 AND c.codigo = $2`, [escola, classe]).then((r) => r.id);

export const disciplinaDe = (ctx, escola, sigla) => ctx.um(`
  SELECT d.id FROM disciplinas d JOIN escolas e ON e.id = d.escola_id WHERE e.codigo = $1 AND d.sigla = $2`, [escola, sigla])
  .then((r) => r.id);

export const alunoPorNome = (ctx, nome) => ctx.um(`
  SELECT a.id, m.id AS matricula FROM alunos a JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
  WHERE a.nome = $1`, [nome]);

/**
 * Abre o acesso restrito na sessão do administrador (confirmando a palavra-passe dele): as rotas da
 * palavra-passe dos directores precisam dele. Devolve o ctx.
 */
export async function comAcessoRestrito(ctx) {
  const r = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: PALAVRA_PASSE });
  if (r.status !== 200) throw new Error(`Acesso restrito: ${r.status} ${JSON.stringify(r.body)}`);
  return ctx;
}
