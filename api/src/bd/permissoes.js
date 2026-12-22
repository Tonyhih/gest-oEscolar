// Revisão de segurança, etapa 03: a API liga-se à base de dados com um utilizador só para os dados.
// O dono das tabelas (o utilizador do Neon) corre as migrações; o papel PAPEL_APP só lê e escreve
// linhas: não cria, altera nem apaga tabelas, não desliga gatilhos e não altera nem apaga a auditoria.
// Corre depois de cada migração (as tabelas novas recebem as permissões) e não faz nada enquanto o
// papel não existir: até lá, a API continua com a ligação de sempre.

export const PAPEL_APP = 'pjschool_app';

// O papel das acções da plataforma e das entradas públicas (migração 025): vê todas as escolas. Não tem
// login: a API (ligada como PAPEL_APP) passa para ele com SET ROLE só nesses pedidos.
export const PAPEL_PLATAFORMA = 'pjschool_plataforma';

const existe = async (cliente, papel) => (await cliente.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [papel])).rows.length > 0;

/**
 * Dá ao papel da API as permissões mínimas. Devolve false se o papel ainda não existir.
 * O papel da plataforma recebe as mesmas permissões sobre as tabelas; a API pode passar para ele, mas
 * não herda as suas políticas (NOINHERIT): sem SET ROLE, a API só vê a escola do pedido.
 */
export async function concederPermissoes(cliente, papel = PAPEL_APP) {
  if (!/^[a-z_][a-z0-9_]*$/.test(papel)) throw new Error('Nome de papel inválido.');
  if (!(await existe(cliente, papel))) return false;
  await concederSobreTabelas(cliente, papel);
  if (papel === PAPEL_APP && (await existe(cliente, PAPEL_PLATAFORMA))) {
    await concederSobreTabelas(cliente, PAPEL_PLATAFORMA);
    await cliente.query(`ALTER ROLE ${PAPEL_APP} NOINHERIT`);
    await cliente.query(`GRANT ${PAPEL_PLATAFORMA} TO ${PAPEL_APP}`);
  }
  return true;
}

async function concederSobreTabelas(cliente, papel) {
  for (const sql of [
    `GRANT USAGE ON SCHEMA public TO ${papel}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${papel}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${papel}`,
    // A auditoria é só de inserção (também há um gatilho que o impede)
    `REVOKE UPDATE, DELETE, TRUNCATE ON auditoria FROM ${papel}`,
    // O registo das migrações e os catálogos nacionais (classes e planos curriculares) são só de leitura para a API
    `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON migracoes, classes_catalogo, catalogo_fontes, catalogo_disciplinas,
       catalogo_cursos, catalogo_planos, catalogo_plano_disciplinas FROM ${papel}`,
  ]) await cliente.query(sql);
}

/** Diz com que utilizador a API está ligada e se é o dono das tabelas (para o registo do arranque). */
export async function quemSouEu(cliente) {
  const { rows } = await cliente.query(`
    SELECT current_user AS utilizador, tableowner = current_user AS dono
    FROM pg_tables WHERE schemaname = 'public' AND tablename = 'utilizadores'`);
  return rows[0] ?? { utilizador: null, dono: null };
}

/**
 * Scripts que trabalham com todas as escolas (primeiro administrador, seed, teste de carga): ligados como
 * a API, passam para o papel da plataforma. Ligados como dono das tabelas não é preciso (a RLS não se aplica).
 */
export async function usarPapelPlataforma(cliente) {
  const { rows } = await cliente.query('SELECT session_user = $1 AS app', [PAPEL_APP]);
  if (rows[0].app) await cliente.query(`SET ROLE ${PAPEL_PLATAFORMA}`);
}
